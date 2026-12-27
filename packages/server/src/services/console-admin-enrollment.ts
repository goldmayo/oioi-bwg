import "server-only";
import { SYSTEM_ROLE } from "@oioi-bwg/contracts/authorization";

import { createHmac, timingSafeEqual } from "node:crypto";
import { entityIdSchema } from "@oioi-bwg/contracts/entity-id";
import { completeSignupSchema, requestSignupOtpSchema } from "@oioi-bwg/contracts/signup";
import { symmetricEncrypt } from "better-auth/crypto";
import { z } from "zod";
import { encryptAdminMfaSecret } from "../auth/admin-mfa-crypto";
import { generateAdminMfaSecret, verifyAdminMfaTotp } from "../auth/admin-mfa-totp";
import { consolePassword } from "../auth/console-credential-migration";
import { buildDelegatedConsoleAbility } from "../auth/console-ability";
import { getDatabase, type Transaction } from "../db";
import { createEntityId } from "../db/entity-id";
import { AppError } from "../errors/app-error";
import { InvitationSubmissionRejected } from "../errors/invitation-submission-rejected";
import {
  findConsoleAuthorizationFacts,
  lockConsoleAuthenticationFacts,
} from "../repositories/admin-mfa-repository";
import * as repo from "../repositories/console-admin-repository";
import { authenticateConsoleMfa } from "./console-mfa-service";

export type AdminConfig = {
  organizationId: string;
  secret: string;
  mfaKey: Uint8Array;
  baseURL: string;
};
export type DeliverInvitation = (email: string, token: string) => Promise<void>;

export function deny(): never {
  throw new AppError("FORBIDDEN");
}

export function validateAdminConfig(config: AdminConfig) {
  entityIdSchema.parse(config.organizationId);
  if (
    config.secret.length < 32 ||
    config.mfaKey.length !== 32 ||
    Buffer.from(config.mfaKey).toString("base64") === config.secret
  )
    deny();
}

export function adminFailure(error: unknown): never {
  if (error instanceof AppError) throw error;
  throw new Error("CONSOLE_ADMIN_OPERATION_FAILED");
}

function signature(config: AdminConfig, parts: string[]) {
  return createHmac("sha256", config.secret)
    .update(JSON.stringify(["console-admin-v1", config.organizationId, ...parts]))
    .digest("base64url");
}

function matches(actual: string, expected: string) {
  const bytes = Buffer.from(actual);
  return bytes.length === expected.length && timingSafeEqual(bytes, Buffer.from(expected));
}

// 커밋이 끝난 뒤 신뢰한 서버 메일 어댑터에 전달한다.
export async function deliverGrant(config: AdminConfig, id: string, deliver: DeliverInvitation) {
  const proof = await repo.loadGrant(getDatabase(), id);
  if (!proof) deny();
  const mac = signature(config, [id, proof.value, proof.expiresAt.toISOString()]);
  const { email } = requestSignupOtpSchema.parse(JSON.parse(proof.value));
  try {
    await deliver(email, id + "." + mac);
    return "submitted" as const;
  } catch (error) {
    if (
      error instanceof InvitationSubmissionRejected ||
      (error instanceof AppError && error.code === "FORBIDDEN")
    )
      return "failed" as const;
    return "unconfirmed" as const;
  }
}

function classifyBootstrap(facts: Awaited<ReturnType<typeof repo.bootstrapFacts>>) {
  if (!facts) return "new";
  if (facts.registrations === 0 && facts.members === 0) return "pending";
  if (facts.registrations === 1 && facts.supers === 1 && facts.matched) return "registered";
  return "inconsistent";
}

export async function consoleBootstrapStatus(organizationId: string) {
  const facts = await repo.bootstrapFacts(getDatabase(), entityIdSchema.parse(organizationId));
  return classifyBootstrap(facts);
}

async function checkOperator(tx: Transaction, grant: repo.Grant) {
  const { account, mfa } = await lockConsoleAuthenticationFacts(tx, grant.actorId);
  if (
    account?.status !== "ACTIVE" ||
    account.role !== "ADMIN" ||
    !mfa?.enabledAt ||
    mfa.version !== grant.version ||
    !(await findConsoleAuthorizationFacts(tx, grant.actorId)) ||
    classifyBootstrap(await repo.bootstrapFacts(tx, grant.organizationId)) !== "pending"
  )
    deny();
}

// 보호된 운영자 실행 전용. 공개 라우트·기존 계정 승격 없이 신규 주소로 최초 등록을 발급한다.
export async function issueFirstSuper(
  config: AdminConfig,
  operator: { email: string; password: string; otp: string },
  recipient: string,
  deliver: DeliverInvitation,
) {
  validateAdminConfig(config);
  const email = requestSignupOtpSchema.parse({ email: recipient }).email.toLowerCase();
  const actor = await authenticateConsoleMfa(
    operator.email,
    operator.password,
    operator.otp,
    config.mfaKey,
  ).catch(adminFailure);
  if (!actor) deny();
  const grant = {
    organizationId: config.organizationId,
    actorId: actor.id,
    version: actor.mfaVersion,
    email,
    role: SYSTEM_ROLE.SUPER_ADMIN,
    invitationId: null,
  };
  const id = await getDatabase()
    .transaction(async (tx) => {
      if (!(await repo.lockOrganization(tx, config.organizationId, true))) deny();
      await checkOperator(tx, grant);
      if (await repo.emailTaken(tx, email)) deny();
      return repo.saveGrant(tx, grant, new Date(Date.now() + 86400000));
    })
    .catch(adminFailure);
  const result = await deliverGrant(config, id, deliver).catch(adminFailure);
  return result === "submitted" ? result : ("failed" as const);
}

async function readGrant(config: AdminConfig, token: string, purpose?: "bootstrap") {
  validateAdminConfig(config);
  const [id, mac, ...extra] = token.split(".");
  if (!id || !mac || extra.length || !entityIdSchema.safeParse(id).success) deny();
  const proof = await repo.loadGrant(getDatabase(), id);
  if (!proof || !matches(mac, signature(config, [id, proof.value, proof.expiresAt.toISOString()])))
    deny();
  const grant = z
    .strictObject({
      organizationId: entityIdSchema,
      actorId: entityIdSchema,
      version: z.number().int().positive(),
      email: requestSignupOtpSchema.shape.email,
      role: z.string(),
      invitationId: entityIdSchema.nullable(),
    })
    .parse(JSON.parse(proof.value));
  if (
    grant.organizationId !== config.organizationId ||
    (purpose === "bootstrap" &&
      (grant.invitationId !== null ||
        proof.identifier !== "admin-bootstrap-" + config.organizationId)) ||
    (grant.role === SYSTEM_ROLE.SUPER_ADMIN) !== (grant.invitationId === null)
  )
    deny();
  return { proof, grant };
}

export async function beginAdminEnrollment(
  config: AdminConfig,
  token: string,
  purpose?: "bootstrap",
) {
  await readGrant(config, token, purpose).catch(adminFailure);
  const secret = generateAdminMfaSecret();
  return { secret, signature: signature(config, [token, secret]) };
}

export async function completeAdminEnrollment(
  config: AdminConfig,
  token: string,
  input: { secret: string; signature: string; password: string; otp: string },
  purpose?: "bootstrap",
) {
  const { proof, grant } = await readGrant(config, token, purpose).catch(adminFailure);
  if (!matches(input.signature, signature(config, [token, input.secret]))) deny();
  const password = completeSignupSchema.shape.password.safeParse(input.password);
  if (!password.success) deny();
  const accountId = createEntityId();
  const key = config.secret;
  const data = {
    passwordHash: await consolePassword.hash(password.data),
    encryptedSecret: encryptAdminMfaSecret(accountId, input.secret, config.mfaKey),
    secret: await symmetricEncrypt({ key, data: "base32:" + input.secret }),
    backupCodes: await symmetricEncrypt({ key, data: "[]" }),
  };
  const { organizationId, invitationId, role, actorId } = grant;
  return getDatabase()
    .transaction(async (tx) => {
      if (!(await repo.lockOrganization(tx, organizationId))) deny();
      if (invitationId) {
        const actor = await repo.readSuper(tx, organizationId, actorId);
        const assigned = await repo.findAdminRole(tx, organizationId, role);
        if (
          actor?.version !== grant.version ||
          !assigned ||
          !buildDelegatedConsoleAbility(JSON.parse(assigned.permission)).rules.length ||
          !(await repo.acceptInvitation(tx, grant))
        )
          deny();
      } else await checkOperator(tx, grant);
      if (!(await repo.consumeGrant(tx, proof.id, proof.value))) deny();
      const step = verifyAdminMfaTotp(input.secret, input.otp, Math.floor(Date.now() / 1000));
      if (step === null) deny();
      await repo.registerAdmin(tx, grant, accountId, { ...data, lastUsedStep: step });
      await repo.recordAdminEvent(tx, {
        organizationId,
        actorId,
        targetId: accountId,
        role,
        action: invitationId ? "accept" : "bootstrap",
      });
      return { accountId };
    })
    .catch(adminFailure);
}
