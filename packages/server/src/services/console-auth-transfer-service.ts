import "server-only";
import { SYSTEM_ROLE } from "@oioi-bwg/contracts/authorization";

import { isDeepStrictEqual } from "node:util";
import { entityIdSchema } from "@oioi-bwg/contracts/entity-id";
import { requestSignupOtpSchema } from "@oioi-bwg/contracts/signup";
import argon2 from "argon2";
import { symmetricDecrypt, symmetricEncrypt } from "better-auth/crypto";

import { readDelegatedAbility } from "../auth/console-ability";
import { reencryptConsoleTotp } from "../auth/console-credential-migration";
import { getDatabase, type Transaction } from "../db";
import {
  findConsoleAuthorizationFacts,
  lockConsoleAuthenticationFacts,
} from "../repositories/admin-mfa-repository";
import {
  bootstrapFacts,
  lockOrganization,
  recordAdminEvent,
  recordRegistration,
} from "../repositories/console-admin-repository";
import {
  insertConsoleIdentity,
  insertConsoleTransfer,
  lockTransferAccounts,
  readTransferRole,
  transferUserExists,
  readCompletedTransfer,
  readTransferEvent,
  readTransferSource,
} from "../repositories/console-auth-transfer-repository";
import { readLoginFacts } from "../repositories/console-login-repository";

type Assignment = {
  operatorId: string;
  operatorVersion: number;
  requestId: string;
  accountId: string;
  organizationId: string;
  roleId: string | null;
  role: string;
  mfaVersion: number;
};

type Keys = { sourceKey: Uint8Array; targetKey: Parameters<typeof reencryptConsoleTotp>[2] };

export class TransferError extends Error {}

async function compareTotp(stored: string, expected: string, key: Keys["targetKey"]) {
  const decrypt = (data: string) => symmetricDecrypt({ key, data });
  const [actual, source] = await Promise.all([decrypt(stored), decrypt(expected)]).catch(() => {
    throw new TransferError("INVALID_CREDENTIAL");
  });
  if (actual !== source) throw new TransferError("TRANSFER_CONFLICT");
}

function supportedHash(hash: string) {
  // 현재 가입·부트스트랩 설정과 이전 Console 설정만 허용한다.
  if (!/^\$argon2id\$v=19\$[mpt=,0-9]+\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/.test(hash))
    return false;
  return (
    !argon2.needsRehash(hash) ||
    !argon2.needsRehash(hash, { memoryCost: 19456, timeCost: 2, parallelism: 1 })
  );
}

// 승인된 운영자 배정표를 한 계정씩 처리한다. DB 오류에는 쿼리 인자가 포함될 수 있다.
export function transferConsoleAdmin(assignment: Assignment, keys: Keys) {
  return runTransfer(assignment, keys, "apply");
}

export function preflightConsoleAdmin(assignment: Assignment, keys: Keys) {
  return runTransfer(assignment, keys, "check");
}

// 고정 역할에는 위임 역할 ID가 없다. 최초 등록과 본인 명의의 감사 이벤트가 이전 증명이다.
async function transferFirstSuper(
  tx: Transaction,
  assignment: Assignment,
  data: Parameters<typeof insertConsoleIdentity>[2],
  apply: boolean,
) {
  const { organizationId, accountId, requestId, role } = assignment;
  const facts = await bootstrapFacts(tx, organizationId);
  const event = await readTransferEvent(tx, requestId);
  if (event) {
    if (
      event.action !== "bootstrap" ||
      event.organizationId !== organizationId ||
      event.actorId !== accountId ||
      event.targetId !== accountId ||
      event.role !== role ||
      !facts?.matched ||
      facts.supers !== 1
    )
      throw new TransferError("TRANSFER_CONFLICT");
    const previous = await readLoginFacts(tx, organizationId, { id: accountId }, apply);
    if (
      previous?.role !== role ||
      previous.email !== data.email ||
      previous.hash !== data.passwordHash
    )
      throw new TransferError("TRANSFER_CONFLICT");
    return { storedSecret: previous.factor };
  }
  if (
    facts?.members ||
    facts?.registrations ||
    (await transferUserExists(tx, accountId, data.email)) ||
    (await readCompletedTransfer(tx, accountId, apply))
  )
    throw new TransferError("TRANSFER_CONFLICT");
  if (!apply) return "ready" as const;
  await insertConsoleIdentity(tx, assignment, data);
  await recordRegistration(tx, accountId, organizationId, null);
  await recordAdminEvent(tx, {
    id: requestId,
    organizationId,
    action: "bootstrap",
    actorId: accountId,
    targetId: accountId,
    role,
  });
  return "transferred" as const;
}

function validateAssignment(assignment: Assignment) {
  const { accountId, organizationId, roleId, role, operatorId, requestId } = assignment;
  const ids = [accountId, organizationId, operatorId, requestId];
  if (roleId !== null) ids.push(roleId);
  if (!ids.every((id) => typeof id === "string" && entityIdSchema.safeParse(id).data === id))
    throw new TransferError("INVALID_ASSIGNMENT");
  if ((role === SYSTEM_ROLE.SUPER_ADMIN) !== (roleId === null))
    throw new TransferError("INVALID_ASSIGNMENT");
  if (
    roleId === null &&
    (operatorId !== accountId || assignment.operatorVersion !== assignment.mfaVersion)
  )
    throw new TransferError("INVALID_ASSIGNMENT");
}

async function runTransfer(assignment: Assignment, keys: Keys, mode: "apply" | "check") {
  validateAssignment(assignment);
  const apply = mode === "apply";
  const { accountId, organizationId, roleId, role, mfaVersion, operatorId, requestId } = assignment;
  const db = getDatabase();
  const source = await readTransferSource(db, accountId).catch(() => {
    throw new TransferError("TRANSFER_READ_FAILED");
  });
  if (
    !source ||
    source.account.role !== "ADMIN" ||
    source.account.status !== "ACTIVE" ||
    source.mfa.version !== mfaVersion ||
    !source.mfa.enabledAt
  )
    throw new TransferError("INELIGIBLE_ACCOUNT");
  const { email, passwordHash, emailVerifiedAt, passwordChangedAt } = source.credential;
  let secret: string;
  let backupCodes: string;
  try {
    if (!requestSignupOtpSchema.safeParse({ email }).success || !supportedHash(passwordHash))
      throw new Error();
    secret = await reencryptConsoleTotp(source.mfa, keys.sourceKey, keys.targetKey);
    backupCodes = await symmetricEncrypt({ key: keys.targetKey, data: "[]" });
  } catch {
    throw new TransferError("INVALID_CREDENTIAL");
  }

  const result = await db
    .transaction(
      async (tx) => {
        if (apply && roleId === null && !(await lockOrganization(tx, organizationId, true)))
          throw new TransferError("TRANSFER_CONFLICT");
        if (apply && operatorId !== accountId)
          await lockTransferAccounts(tx, operatorId, accountId);
        const current = apply
          ? await lockConsoleAuthenticationFacts(tx, accountId)
          : await readTransferSource(tx, accountId);
        if (!isDeepStrictEqual(source, current)) throw new TransferError("SOURCE_CHANGED");
        if (roleId === null)
          return transferFirstSuper(
            tx,
            assignment,
            { email, passwordHash, secret, backupCodes },
            apply,
          );
        const actor = await findConsoleAuthorizationFacts(tx, operatorId);
        if (
          actor?.status !== "ACTIVE" ||
          actor.role !== "ADMIN" ||
          !actor.enabledAt ||
          actor.version !== assignment.operatorVersion
        )
          throw new TransferError("OPERATOR_REJECTED");
        const assigned = await readTransferRole(tx, organizationId, roleId, apply);
        if (assigned?.role !== role || !readDelegatedAbility(role, assigned.permission))
          throw new TransferError("INVALID_ROLE");
        const previous = await readCompletedTransfer(tx, accountId, apply);
        if (previous) {
          const { record, target } = previous;
          if (
            record.organizationId !== organizationId ||
            record.roleId !== roleId ||
            record.role !== role ||
            record.mfaVersion !== mfaVersion ||
            record.emailVerifiedAt !== emailVerifiedAt ||
            record.passwordChangedAt !== passwordChangedAt ||
            target?.email !== email ||
            target.password !== passwordHash ||
            target.role !== role
          )
            throw new TransferError("TRANSFER_CONFLICT");
          return { storedSecret: target.secret };
        }
        if (!apply) {
          if (await transferUserExists(tx, accountId, email))
            throw new TransferError("TRANSFER_CONFLICT");
          return "ready" as const;
        }
        await insertConsoleTransfer(
          tx,
          {
            accountId,
            operatorId,
            requestId,
            organizationId,
            roleId,
            role,
            mfaVersion,
            emailVerifiedAt,
            passwordChangedAt,
          },
          { email, passwordHash, secret, backupCodes },
        );
        return "transferred" as const;
      },
      apply ? undefined : { accessMode: "read only", isolationLevel: "repeatable read" },
    )
    .catch((error: unknown) => {
      if (error instanceof TransferError) throw error;
      throw new TransferError(apply ? "TRANSFER_WRITE_FAILED" : "TRANSFER_READ_FAILED");
    });
  if (typeof result === "string") return result;
  // 이미 완료한 계정은 쓰기 없이 동일 스냅샷의 증명을 잠금 밖에서 대조한다.
  await compareTotp(result.storedSecret, secret, keys.targetKey);
  return "skipped" as const;
}
