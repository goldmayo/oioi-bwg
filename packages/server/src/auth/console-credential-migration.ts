import "server-only";

import argon2 from "argon2";
import { symmetricEncrypt } from "better-auth/crypto";

import type { adminMfa } from "../db/schema";
import { decryptAdminMfaSecret } from "./admin-mfa-crypto";

/** Better Auth emailAndPassword.password에 연결할 기존 Console의 Argon2id 정책. */
export const consolePassword = {
  hash(password: string) {
    return argon2.hash(password, { type: argon2.argon2id });
  },
  async verify({ hash, password }: { hash: string; password: string }) {
    if (!hash.startsWith("$argon2id$")) return false;
    try {
      return await argon2.verify(hash, password);
    } catch {
      return false;
    }
  },
};

/** 전환 전용. 활성 계정에 귀속된 TOTP만 변환하며 원본과 사용 이력은 변경하지 않는다. */
export async function reencryptConsoleTotp(
  mfa: typeof adminMfa.$inferSelect,
  sourceKey: Uint8Array,
  targetKey: Parameters<typeof symmetricEncrypt>[0]["key"],
) {
  if (!mfa.enabledAt || !mfa.encryptedSecret || mfa.lastUsedStep === null) {
    throw new Error("활성 MFA 등록이 필요합니다.");
  }
  const secret = decryptAdminMfaSecret(mfa.accountId, mfa.encryptedSecret, sourceKey);
  if (!/^[A-Z2-7]{32}$/.test(secret)) throw new Error("MFA 시크릿 형식이 올바르지 않습니다.");
  return symmetricEncrypt({ key: targetKey, data: `base32:${secret}` });
}
