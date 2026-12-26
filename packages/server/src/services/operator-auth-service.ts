import "server-only";

import { createHash, randomBytes, randomInt } from "node:crypto";
import { waveformPolicy } from "@oioi-bwg/authorization";
import type {
  OperatorDeviceGrant,
  OperatorExchangeResult,
} from "@oioi-bwg/contracts/operator-auth";
import { auditAction } from "../audit/console-actions";
import { createOperatorContext } from "../auth/console-ability";
import { requireUser, type RequestContext } from "../auth/request-context";
import { getDatabase, type DbExecutor, type Transaction } from "../db";
import { createEntityId } from "../db/entity-id";
import { AppError } from "../errors/app-error";
import { findConsoleAuthorizationFacts } from "../repositories/admin-mfa-repository";
import { lockOrganization } from "../repositories/console-admin-repository";
import {
  OperatorSessionConflictError,
  approveOperatorSession,
  exchangeOperatorSession,
  findOperatorSessionByDevice,
  findOperatorSessionByToken,
  insertOperatorSession,
  lockOperatorAccount,
  purgeOperatorSessions,
  revokeOperatorSession,
} from "../repositories/operator-session-repository";
import { recordAccessDenial } from "./console-access-audit";
import { consoleAuditScope, recordConsoleAudit } from "./console-audit";
import { authorizeOperatorAccount } from "./console-request-authorization";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const invalid = () => new AppError("UNAUTHENTICATED");

// 인가 재검사만 구별한다. 연결 잠금을 해제하고 롤백한 뒤 별도 이력으로 남긴다.
class OperatorAccessDenied extends Error {
  constructor(
    readonly organizationId: string,
    readonly actor: { channel: "console" | "operator"; accountId: string },
  ) {
    super("FORBIDDEN");
  }
}

async function rethrowOperatorFailure(error: unknown): Promise<never> {
  if (!(error instanceof OperatorAccessDenied)) throw error;
  const { organizationId, actor } = error;
  await recordAccessDenial({ organizationId, actor }, "operator");
  throw new AppError("FORBIDDEN");
}

async function currentAccount(
  db: DbExecutor,
  accountId: string,
  mfaVersion: number,
  organizationId: string | null,
  consoleSessionId: string | null,
  changeChannel?: "console" | "operator",
) {
  if (organizationId !== null) {
    if (!consoleSessionId) throw invalid();
    try {
      return await authorizeOperatorAccount(
        db,
        organizationId,
        accountId,
        mfaVersion,
        consoleSessionId,
      );
    } catch (error) {
      if (changeChannel && error instanceof AppError && error.code === "FORBIDDEN")
        throw new OperatorAccessDenied(organizationId, { channel: changeChannel, accountId });
      throw error;
    }
  }
  if (consoleSessionId !== null) throw invalid();
  const facts = await findConsoleAuthorizationFacts(db, accountId);
  if (
    !facts ||
    facts.status !== "ACTIVE" ||
    facts.role !== "ADMIN" ||
    !facts.enabledAt ||
    facts.version !== mfaVersion
  )
    throw invalid();
  return createOperatorContext(facts.id, null);
}

// 역할·계정 회수와 같은 순서로 조직 → 계정 → 연결을 잠근다. 일반 토큰 조회는 잠그지 않는다.
async function lockApproval(tx: Transaction, organizationId: string | null, accountId: string) {
  if (organizationId !== null && !(await lockOrganization(tx, organizationId))) throw invalid();
  if (!(await lockOperatorAccount(tx, accountId))) throw invalid();
}

/** HTTP adapter가 기본 비활성·Origin/빈도 제한을 검사한 뒤 호출한다. */
export async function createOperatorGrant(
  now = new Date(),
  organizationId: string | null = null,
): Promise<OperatorDeviceGrant> {
  const db = getDatabase();
  await purgeOperatorSessions(db, new Date(now.getTime() - 86400000).toISOString());
  for (let attempt = 0; attempt < 3; attempt++) {
    const deviceCode = randomBytes(32).toString("hex");
    const code = Array.from({ length: 8 }, () => alphabet[randomInt(alphabet.length)]).join("");
    const userCode = `${code.slice(0, 4)}-${code.slice(4)}`;
    const expiresAt = new Date(now.getTime() + 600000).toISOString();
    try {
      await insertOperatorSession(db, {
        organizationId,
        deviceHash: hash(deviceCode),
        userCodeHash: hash(userCode),
        createdAt: now.toISOString(),
        expiresAt,
      });
      return { deviceCode, userCode, expiresAt, intervalSeconds: 5 };
    } catch (error) {
      if (!(error instanceof OperatorSessionConflictError)) throw error;
    }
  }
  throw new Error("Operator grant allocation failed");
}

/** 연결 화면과 승인 API는 본문을 받기 전에 같은 Console 권한을 검사한다. */
export async function requireOperatorApproval(ctx: RequestContext) {
  requireUser(ctx);
  const scope = consoleAuditScope(ctx);
  if (!waveformPolicy.canApproveOperator(ctx.ability)) {
    await recordAccessDenial(scope, "operator");
    throw new AppError("FORBIDDEN");
  }
  return scope;
}

/** 기대 MFA version은 브라우저 인증 guard의 증명이며 client body에서 받지 않는다. */
export async function approveOperatorGrant(
  ctx: RequestContext,
  expectedMfaVersion: number,
  userCode: string,
  now = new Date(),
  consoleSession?: { id: string; organizationId: string },
) {
  const scope = await requireOperatorApproval(ctx);
  const { accountId } = scope.actor;
  if (scope.organizationId !== (consoleSession?.organizationId ?? null)) throw invalid();
  await getDatabase()
    .transaction(async (tx) => {
      await lockApproval(tx, scope.organizationId, accountId);
      await currentAccount(
        tx,
        accountId,
        expectedMfaVersion,
        scope.organizationId,
        consoleSession?.id ?? null,
        "console",
      );
      const row = await approveOperatorSession(
        tx,
        hash(userCode),
        { accountId, mfaVersion: expectedMfaVersion, consoleSession },
        now.toISOString(),
      );
      if (!row) throw invalid();
      await recordConsoleAudit(tx, {
        ...scope,
        id: createEntityId(),
        action: auditAction.operatorApproved,
        outcome: "success",
        details: { connectionId: row.id },
      });
    })
    .catch(rethrowOperatorFailure);
  return { approved: true as const };
}

export async function exchangeOperatorGrant(
  deviceCode: string,
  now = new Date(),
  organizationId: string | null = null,
): Promise<OperatorExchangeResult> {
  const db = getDatabase();
  const deviceHash = hash(deviceCode);
  const row = await findOperatorSessionByDevice(db, deviceHash);
  if (
    !row ||
    row.organizationId !== organizationId ||
    Date.parse(row.expiresAt) <= now.getTime() ||
    row.exchangedAt ||
    row.revokedAt
  )
    throw invalid();
  const { accountId, mfaVersion, consoleSessionId } = row;
  if (!accountId || !mfaVersion) return { status: "pending" };
  const accessToken = `oioi_${randomBytes(32).toString("hex")}`;
  const expiresAt = new Date(now.getTime() + 28800000).toISOString();
  await db
    .transaction(async (tx) => {
      await lockApproval(tx, organizationId, accountId);
      await currentAccount(tx, accountId, mfaVersion, organizationId, consoleSessionId, "operator");
      const claimed = await exchangeOperatorSession(
        tx,
        deviceHash,
        { tokenHash: hash(accessToken), tokenExpiresAt: expiresAt },
        now.toISOString(),
      );
      if (claimed?.id !== row.id) throw invalid();
      await recordConsoleAudit(tx, {
        id: createEntityId(),
        organizationId,
        actor: { channel: "operator", accountId },
        action: auditAction.operatorExchanged,
        outcome: "success",
        details: { connectionId: claimed.id },
      });
    })
    .catch(rethrowOperatorFailure);
  return { status: "authorized", accessToken, expiresAt };
}

async function readToken(
  db: DbExecutor,
  accessToken: string,
  now: Date,
  organizationId: string | null,
) {
  if (!/^oioi_[a-f0-9]{64}$/.test(accessToken)) throw invalid();
  const row = await findOperatorSessionByToken(db, hash(accessToken), now.toISOString());
  if (!row || row.organizationId !== organizationId) throw invalid();
  const { id, accountId, mfaVersion, consoleSessionId, tokenExpiresAt } = row;
  if (!accountId || !mfaVersion || !tokenExpiresAt) throw invalid();
  return { id, accountId, mfaVersion, consoleSessionId, tokenExpiresAt };
}

/** 제한된 operator HTTP 진입점만 사용한다. 일반 관리 cookie/Runner 인증으로 대체하지 않는다. */
export async function authorizeOperatorToken(
  accessToken: string,
  now = new Date(),
  organizationId: string | null = null,
  change?: "revoke",
) {
  const db = getDatabase();
  const row = await readToken(db, accessToken, now, organizationId);
  const context = await currentAccount(
    db,
    row.accountId,
    row.mfaVersion,
    organizationId,
    row.consoleSessionId,
    change === "revoke" ? "operator" : undefined,
  ).catch(rethrowOperatorFailure);
  return {
    context,
    accountId: row.accountId,
    expiresAt: new Date(row.tokenExpiresAt).toISOString(),
  };
}

export async function revokeOperatorToken(
  accessToken: string,
  now = new Date(),
  organizationId: string | null = null,
) {
  await getDatabase()
    .transaction(async (tx) => {
      const row = await readToken(tx, accessToken, now, organizationId);
      await lockApproval(tx, organizationId, row.accountId);
      await currentAccount(
        tx,
        row.accountId,
        row.mfaVersion,
        organizationId,
        row.consoleSessionId,
        "operator",
      );
      const revoked = await revokeOperatorSession(tx, hash(accessToken), now.toISOString());
      if (revoked?.id !== row.id) throw invalid();
      await recordConsoleAudit(tx, {
        id: createEntityId(),
        organizationId,
        actor: { channel: "operator", accountId: row.accountId },
        action: auditAction.operatorReleased,
        outcome: "success",
        details: { connectionId: revoked.id },
      });
    })
    .catch(rethrowOperatorFailure);
  return { revoked: true as const };
}
