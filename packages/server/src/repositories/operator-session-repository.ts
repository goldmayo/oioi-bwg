import "server-only";
import { and, eq, gt, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { isPostgresUniqueViolation } from "../db/postgres-error";
import type { DbExecutor, Transaction } from "../db";
import { account, adminMfa, consoleAuthSchema, operatorSession } from "../db/schema";

export async function lockOperatorAccount(tx: Transaction, accountId: string) {
  const [row] = await tx
    .select({ id: account.id })
    .from(account)
    .where(eq(account.id, accountId))
    .for("update");
  return !!row;
}

export class OperatorSessionConflictError extends Error {}

export async function insertOperatorSession(
  executor: DbExecutor,
  input: {
    deviceHash: string;
    userCodeHash: string;
    organizationId?: string | null;
    createdAt: string;
    expiresAt: string;
  },
) {
  try {
    const [row] = await executor.insert(operatorSession).values(input).returning();
    return row!;
  } catch (error) {
    if (
      isPostgresUniqueViolation(error, "operator_session_user_code_hash_key") ||
      isPostgresUniqueViolation(error, "operator_session_device_hash_key")
    ) {
      throw new OperatorSessionConflictError("OPERATOR_SESSION_CONFLICT");
    }
    throw error;
  }
}
export async function findOperatorSessionByDevice(executor: DbExecutor, deviceHash: string) {
  const [row] = await executor
    .select()
    .from(operatorSession)
    .where(eq(operatorSession.deviceHash, deviceHash));
  return row;
}
/** 같은 user code의 승인자를 나중에 교체하지 않는다. */
export async function approveOperatorSession(
  executor: DbExecutor,
  userCodeHash: string,
  proof: {
    accountId: string;
    mfaVersion: number;
    consoleSession?: { id: string; organizationId: string };
  },
  now: string,
) {
  const { consoleSession, ...identity } = proof;
  const [row] = await executor
    .update(operatorSession)
    .set({ ...identity, consoleSessionId: consoleSession?.id, approvedAt: now })
    .where(
      and(
        eq(operatorSession.userCodeHash, userCodeHash),
        consoleSession
          ? eq(operatorSession.organizationId, consoleSession.organizationId)
          : isNull(operatorSession.organizationId),
        isNull(operatorSession.approvedAt),
        gt(operatorSession.expiresAt, now),
      ),
    )
    .returning();
  return row;
}
/** 조건부 단일 SQL로 한 요청만 token 교환을 소유한다. */
export async function exchangeOperatorSession(
  executor: DbExecutor,
  deviceHash: string,
  token: { tokenHash: string; tokenExpiresAt: string },
  now: string,
) {
  const [row] = await executor
    .update(operatorSession)
    .set({ ...token, exchangedAt: now })
    .where(
      and(
        eq(operatorSession.deviceHash, deviceHash),
        isNotNull(operatorSession.approvedAt),
        isNull(operatorSession.exchangedAt),
        isNull(operatorSession.revokedAt),
        gt(operatorSession.expiresAt, now),
      ),
    )
    .returning();
  return row;
}
export async function findOperatorSessionByToken(
  executor: DbExecutor,
  tokenHash: string,
  now: string,
) {
  const [row] = await executor
    .select()
    .from(operatorSession)
    .where(
      and(
        eq(operatorSession.tokenHash, tokenHash),
        isNull(operatorSession.revokedAt),
        gt(operatorSession.tokenExpiresAt, now),
      ),
    );
  return row;
}
export async function revokeOperatorSession(executor: DbExecutor, tokenHash: string, now: string) {
  const [row] = await executor
    .update(operatorSession)
    .set({ revokedAt: now })
    .where(and(eq(operatorSession.tokenHash, tokenHash), isNull(operatorSession.revokedAt)))
    .returning({ id: operatorSession.id });
  return row;
}
type MemberTarget = { accountId: string } | { organizationId: string; role: string };

function memberConnections(tx: Transaction, target: MemberTarget) {
  if ("accountId" in target) return eq(operatorSession.accountId, target.accountId);
  const { organizationId, role } = target;
  const { member } = consoleAuthSchema;
  const users = tx
    .select({ id: member.userId })
    .from(member)
    .where(and(eq(member.organizationId, organizationId), eq(member.role, role)));
  return and(
    eq(operatorSession.organizationId, organizationId),
    inArray(operatorSession.accountId, users),
  );
}

/** 세션 연쇄 삭제나 MFA 버전 변경 전에 아직 유효한 승인만 잠근다. 미교환 승인은 연결 만료를 따른다. */
export function lockActiveOperatorConnections(tx: Transaction, target: MemberTarget | "all") {
  const o = operatorSession;
  const s = consoleAuthSchema.session;
  return tx
    .select({
      connectionId: o.id,
      organizationId: o.organizationId,
      approvedBy: adminMfa.accountId,
    })
    .from(o)
    .innerJoin(account, eq(account.id, o.accountId))
    .innerJoin(
      adminMfa,
      and(eq(adminMfa.accountId, o.accountId), eq(adminMfa.version, o.mfaVersion)),
    )
    .leftJoin(s, eq(s.id, o.consoleSessionId))
    .where(
      and(
        target === "all" ? undefined : memberConnections(tx, target),
        eq(account.role, "ADMIN"),
        eq(account.status, "ACTIVE"),
        isNotNull(adminMfa.enabledAt),
        isNotNull(o.approvedAt),
        isNull(o.revokedAt),
        sql`coalesce(${o.tokenExpiresAt}, ${o.expiresAt}) > statement_timestamp()`,
        or(isNull(o.consoleSessionId), gt(s.expiresAt, sql`statement_timestamp()`)),
      ),
    )
    .orderBy(o.id)
    .for("update", { of: o });
}

/** 권한 회수 시 이미 승인한 미교환 연결까지 제거해 권한 복구 시에도 재사용을 차단한다. */
export function revokeOperatorConnections(tx: Transaction, target: MemberTarget) {
  return tx.delete(operatorSession).where(memberConnections(tx, target));
}

/** 만료 후 보존 기한을 지난 연결만 정리한다. 활성 token은 grant 만료 뒤에도 보존한다. */
export function purgeOperatorSessions(executor: DbExecutor, before: string) {
  return executor
    .delete(operatorSession)
    .where(
      and(
        lt(operatorSession.expiresAt, before),
        or(isNull(operatorSession.tokenExpiresAt), lt(operatorSession.tokenExpiresAt, before)),
      ),
    );
}
