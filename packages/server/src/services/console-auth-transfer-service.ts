import "server-only";

import { isDeepStrictEqual } from "node:util";
import { entityIdSchema } from "@oioi-bwg/contracts/entity-id";
import { requestSignupOtpSchema } from "@oioi-bwg/contracts/signup";
import argon2 from "argon2";
import { symmetricEncrypt } from "better-auth/crypto";

import { reencryptConsoleTotp } from "../auth/console-credential-migration";
import { getDatabase } from "../db";
import { lockConsoleAuthenticationFacts } from "../repositories/admin-mfa-repository";
import {
  insertConsoleTransfer,
  lockTransferRole,
  readCompletedTransfer,
  readTransferSource,
} from "../repositories/console-auth-transfer-repository";

type Assignment = {
  operatorId: string;
  requestId: string;
  accountId: string;
  organizationId: string;
  roleId: string;
  role: string;
  mfaVersion: number;
};

type Keys = { sourceKey: Uint8Array; targetKey: Parameters<typeof reencryptConsoleTotp>[2] };

class TransferConflict extends Error {}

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
export async function transferConsoleAdmin(assignment: Assignment, keys: Keys) {
  const { accountId, organizationId, roleId, role, mfaVersion, operatorId, requestId } = assignment;
  if (
    ![accountId, organizationId, roleId, operatorId, requestId].every(
      (id) => typeof id === "string" && entityIdSchema.safeParse(id).data === id,
    )
  )
    throw new Error("INVALID_ASSIGNMENT");
  const db = getDatabase();
  const source = await readTransferSource(db, accountId).catch(() => {
    throw new Error("TRANSFER_READ_FAILED");
  });
  if (
    !source ||
    source.account.role !== "ADMIN" ||
    source.account.status !== "ACTIVE" ||
    source.mfa.version !== mfaVersion ||
    !source.mfa.enabledAt
  )
    throw new Error("INELIGIBLE_ACCOUNT");
  const { email, passwordHash, emailVerifiedAt, passwordChangedAt } = source.credential;
  let secret: string;
  let backupCodes: string;
  try {
    if (!requestSignupOtpSchema.safeParse({ email }).success || !supportedHash(passwordHash))
      throw new Error();
    secret = await reencryptConsoleTotp(source.mfa, keys.sourceKey, keys.targetKey);
    backupCodes = await symmetricEncrypt({ key: keys.targetKey, data: "[]" });
  } catch {
    throw new Error("INVALID_CREDENTIAL");
  }

  return db
    .transaction(async (tx) => {
      const current = await lockConsoleAuthenticationFacts(tx, accountId);
      if (!isDeepStrictEqual(source, current)) throw new TransferConflict("SOURCE_CHANGED");
      const assigned = await lockTransferRole(tx, organizationId, roleId);
      if (!assigned || assigned !== role) throw new TransferConflict("INVALID_ROLE");
      const previous = await readCompletedTransfer(tx, accountId);
      if (previous) {
        const { record, target } = previous;
        if (
          record.organizationId === organizationId &&
          record.roleId === roleId &&
          record.role === role &&
          record.mfaVersion === mfaVersion &&
          record.emailVerifiedAt === emailVerifiedAt &&
          record.passwordChangedAt === passwordChangedAt &&
          target?.email === email &&
          target.password === passwordHash &&
          target.role === role
        )
          return "skipped" as const;
        throw new TransferConflict("TRANSFER_CONFLICT");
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
    })
    .catch((error: unknown) => {
      if (error instanceof TransferConflict) throw error;
      throw new Error("TRANSFER_WRITE_FAILED");
    });
}
