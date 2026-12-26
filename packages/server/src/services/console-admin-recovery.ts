import "server-only";
import { SYSTEM_ROLE } from "@oioi-bwg/contracts/authorization";

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { entityIdSchema } from "@oioi-bwg/contracts/entity-id";
import { symmetricDecrypt, symmetricEncrypt } from "better-auth/crypto";
import { z } from "zod";
import { auditAction } from "../audit/console-actions";
import { decryptAdminMfaSecret, encryptAdminMfaSecret } from "../auth/admin-mfa-crypto";
import { generateAdminMfaSecret, verifyAdminMfaTotp } from "../auth/admin-mfa-totp";
import { consolePassword } from "../auth/console-credential-migration";
import { getDatabase, type Transaction } from "../db";
import { createEntityId } from "../db/entity-id";
import { lockConsoleAuthenticationFacts } from "../repositories/admin-mfa-repository";
import {
  loadGrant,
  lockOrganization,
  readSuper,
  recordAdminEvent,
} from "../repositories/console-admin-repository";
import { revokeTransferredSessions } from "../repositories/console-auth-session-repository";
import { consumeLoginProof, readLoginFacts } from "../repositories/console-login-repository";
import {
  discardRecoveryGrant,
  advanceRecoveryGrant,
  replaceAdminFactor,
  replaceRecoveryGrant,
} from "../repositories/console-recovery-repository";
import {
  adminFailure,
  deny,
  validateAdminConfig,
  type AdminConfig,
} from "./console-admin-enrollment";
import { recordConsoleAudit, recordOperatorRevocations } from "./console-audit";

const approvalSchema = z.strictObject({
  accountId: entityIdSchema,
  expectedVersion: z.int().positive().lt(2147483647),
  requestId: entityIdSchema,
  operatorUid: z.int().nonnegative().lte(2147483647),
});
const grantSchema = z.strictObject({ requestId: entityIdSchema, mac: z.string().length(43) });
type Facts = NonNullable<Awaited<ReturnType<typeof readLoginFacts>>>;
const prefix = "admin-recovery-";

// 승인 대상의 비밀번호·인증기·소속이 바뀌면 발급한 증명도 무효가 된다.
// DB에는 토큰, 비밀번호, 새 등록 키의 원문을 저장하지 않는다.
function proofValue(
  config: AdminConfig,
  facts: Facts,
  requestId: string,
  token: string,
  setup?: { secret: string; signature: string },
) {
  const mac = createHmac("sha256", config.secret)
    .update(config.mfaKey)
    .update(
      JSON.stringify([
        prefix,
        config.organizationId,
        facts,
        requestId,
        token,
        setup?.secret,
        setup?.signature,
      ]),
    )
    .digest("base64url");
  return JSON.stringify({ requestId, mac });
}

async function lockTarget(tx: Transaction, config: AdminConfig, id: string) {
  const { organizationId } = config;
  if (!(await lockOrganization(tx, organizationId))) deny();
  await lockConsoleAuthenticationFacts(tx, id);
  const facts = await readLoginFacts(tx, organizationId, { id }, true);
  if (
    !facts?.hash ||
    !facts.encryptedSecret ||
    (facts.role === SYSTEM_ROLE.SUPER_ADMIN && !(await readSuper(tx, organizationId, id)))
  )
    deny();
  return facts;
}

// 보호된 운영자 CLI에서만 호출한다. 기존 인증기는 새 OTP가 확인되기 전까지 유지한다.
export async function issueAdminRecovery(
  config: AdminConfig,
  input: z.input<typeof approvalSchema>,
  deliver: (token: string) => Promise<void>,
) {
  validateAdminConfig(config);
  const { accountId, expectedVersion, operatorUid, requestId } = approvalSchema.parse(input);
  const db = getDatabase();
  const id = createEntityId();
  const token = id + "." + randomBytes(32).toString("base64url");
  const adminEventId = createEntityId();
  await db
    .transaction(async (tx) => {
      const facts = await lockTarget(tx, config, accountId);
      if (facts.version !== expectedVersion || !facts.encryptedSecret) deny();
      const original = decryptAdminMfaSecret(accountId, facts.encryptedSecret, config.mfaKey);
      if (
        (await symmetricDecrypt({ key: config.secret, data: facts.factor })) !==
        "base32:" + original
      )
        deny();
      await recordAdminEvent(tx, {
        id: adminEventId,
        organizationId: config.organizationId,
        operatorUid,
        recoveryRequestId: requestId,
        action: "issueRecovery",
        targetId: accountId,
      });
      await replaceRecoveryGrant(
        tx,
        id,
        prefix + accountId,
        proofValue(config, facts, requestId, token),
      );
    })
    .catch(adminFailure);
  try {
    await deliver(token);
  } catch {
    // 발급 원장은 이미 커밋됐다. 파일·파이프 전달 실패와 해당 증명의 실제 폐기를 구별한다.
    await db
      .transaction(async (tx) => {
        const discarded = await discardRecoveryGrant(tx, id);
        await recordConsoleAudit(tx, {
          id: createEntityId(),
          organizationId: config.organizationId,
          actor: { channel: "host", uid: operatorUid },
          action: auditAction.recoveryDeliveryFailed,
          outcome: "failed",
          details: { adminEventId, proofDiscarded: discarded.length === 1 },
        });
      })
      .catch(async () => {
        // 실패 이력 저장 장애가 전달에 실패한 증명을 다시 사용 가능하게 만들면 안 된다.
        await discardRecoveryGrant(db, id).catch(adminFailure);
        throw new Error("CONSOLE_RECOVERY_CLEANUP_FAILED");
      });
    throw new Error("CONSOLE_RECOVERY_DELIVERY_FAILED");
  }
}

async function readRecovery(
  config: AdminConfig,
  token: string,
  setup?: { secret: string; signature: string },
) {
  validateAdminConfig(config);
  const id = token.split(".")[0];
  if (!id || !entityIdSchema.safeParse(id).success) deny();
  const db = getDatabase();
  const proof = await loadGrant(db, id);
  if (!proof?.identifier.startsWith(prefix)) deny();
  const accountId = entityIdSchema.parse(proof.identifier.slice(prefix.length));
  const facts = await readLoginFacts(db, config.organizationId, { id: accountId });
  if (!facts?.hash) deny();
  const { requestId } = grantSchema.parse(JSON.parse(proof.value));
  const expected = Buffer.from(proofValue(config, facts, requestId, token, setup));
  const actual = Buffer.from(proof.value);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) deny();
  return { proof, facts, requestId };
}

export async function beginAdminRecovery(config: AdminConfig, token: string, password: string) {
  const { proof, facts, requestId } = await readRecovery(config, token).catch(adminFailure);
  if (!facts.hash || !(await consolePassword.verify({ hash: facts.hash, password }))) deny();
  const setup = {
    secret: generateAdminMfaSecret(),
    signature: randomBytes(32).toString("base64url"),
  };
  await getDatabase()
    .transaction(async (tx) => {
      const current = await lockTarget(tx, config, facts.id);
      if (
        !isDeepStrictEqual(current, facts) ||
        !(await advanceRecoveryGrant(tx, proof, proofValue(config, facts, requestId, token, setup)))
      )
        deny();
    })
    .catch(adminFailure);
  return { ...setup, expiresAt: proof.expiresAt.toISOString() };
}

export async function completeAdminRecovery(
  config: AdminConfig,
  token: string,
  setup: { secret: string; signature: string; otp: string },
) {
  const { proof, facts, requestId } = await readRecovery(config, token, setup).catch(adminFailure);
  const { secret, otp } = setup;
  const encryptedSecret = encryptAdminMfaSecret(facts.id, secret, config.mfaKey);
  const key = config.secret;
  const factor = await symmetricEncrypt({ key, data: "base32:" + secret });
  const backupCodes = await symmetricEncrypt({ key, data: "[]" });
  await getDatabase()
    .transaction(async (tx) => {
      const current = await lockTarget(tx, config, facts.id);
      if (!isDeepStrictEqual(current, facts)) deny();
      const step = verifyAdminMfaTotp(secret, otp, Math.floor(Date.now() / 1000));
      if (step === null || !(await consumeLoginProof(tx, proof)).length) deny();
      await recordOperatorRevocations(
        tx,
        { accountId: facts.id },
        { channel: "console", accountId: facts.id },
        "recovery",
      );
      if (
        !(await replaceAdminFactor(tx, facts, {
          encryptedSecret,
          secret: factor,
          backupCodes,
          lastUsedStep: step,
        }))
      )
        deny();
      await revokeTransferredSessions(tx, facts.id, "access");
      await recordAdminEvent(tx, {
        organizationId: config.organizationId,
        actorId: facts.id,
        targetId: facts.id,
        recoveryRequestId: requestId,
        action: "recover",
      });
    })
    .catch(adminFailure);
}
