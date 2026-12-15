import "server-only";

import { isDeepStrictEqual } from "node:util";
import { entityIdSchema } from "@oioi-bwg/contracts/entity-id";
import { requestSignupOtpSchema } from "@oioi-bwg/contracts/signup";
import argon2 from "argon2";
import { symmetricDecrypt, symmetricEncrypt } from "better-auth/crypto";

import { readDelegatedAbility } from "../auth/console-ability";
import { reencryptConsoleTotp } from "../auth/console-credential-migration";
import { getDatabase } from "../db";
import {
  findConsoleAuthorizationFacts,
  lockConsoleAuthenticationFacts,
} from "../repositories/admin-mfa-repository";
import {
  insertConsoleTransfer,
  lockTransferAccounts,
  readTransferRole,
  transferUserExists,
  readCompletedTransfer,
  readTransferSource,
} from "../repositories/console-auth-transfer-repository";

type Assignment = {
  operatorId: string;
  operatorVersion: number;
  requestId: string;
  accountId: string;
  organizationId: string;
  roleId: string;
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

async function runTransfer(assignment: Assignment, keys: Keys, mode: "apply" | "check") {
  const apply = mode === "apply";
  const { accountId, organizationId, roleId, role, mfaVersion, operatorId, requestId } = assignment;
  if (
    ![accountId, organizationId, roleId, operatorId, requestId].every(
      (id) => typeof id === "string" && entityIdSchema.safeParse(id).data === id,
    )
  )
    throw new TransferError("INVALID_ASSIGNMENT");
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
        if (apply && operatorId !== accountId)
          await lockTransferAccounts(tx, operatorId, accountId);
        const current = apply
          ? await lockConsoleAuthenticationFacts(tx, accountId)
          : await readTransferSource(tx, accountId);
        if (!isDeepStrictEqual(source, current)) throw new TransferError("SOURCE_CHANGED");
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
