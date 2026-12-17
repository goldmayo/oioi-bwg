import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { generateSync } from "otplib";
import { afterAll, expect, test, vi } from "vitest";

import { encryptAdminMfaSecret } from "@oioi-bwg/server/auth/admin-mfa-crypto";
import { generateAdminMfaSecret, verifyAdminMfaTotp } from "@oioi-bwg/server/auth/admin-mfa-totp";
import { getDatabase } from "@oioi-bwg/server/db";
import { createEntityId } from "@oioi-bwg/server/db/entity-id";
import { account, adminMfa, consoleAdminEvent } from "@oioi-bwg/server/db/schema";
import { bootstrapConsoleAdminCredential } from "@oioi-bwg/server/services/console-admin-bootstrap-service";
import {
  beginConsoleLogin,
  completeConsoleLogin,
} from "@oioi-bwg/server/services/console-login-service";
import { createConsoleRequestAuthorization } from "@oioi-bwg/server/services/console-request-authorization";
import { executeAccess } from "../../src/operators/console-oci-access";

const url = new URL(process.env.DATABASE_URL ?? "http://invalid");
if (
  !["postgres:", "postgresql:"].includes(url.protocol) ||
  url.hostname !== "127.0.0.1" ||
  url.search ||
  !/^\/oioi_m7_test_[a-z0-9_]+$/.test(url.pathname)
)
  throw new Error("Refusing non-isolated database");
const db = getDatabase();
afterAll(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  await db.$client.end();
});

function issuedToken(value: Awaited<ReturnType<typeof executeAccess>>) {
  if (!value.success || !("token" in value) || !value.token)
    throw new Error("Expected a private grant");
  return value.token;
}

test("호스트 작업자는 최초 등록과 복구에 같은 조직을 사용하고 개인 운영자 UID로 승인 이력을 남긴다", async () => {
  const [target] = await db.$client<{ name: string; role: string; serverStartedAt: string }[]>`
    select current_database() as name, current_user as role,
      extract(epoch from pg_postmaster_start_time())::text as "serverStartedAt"
  `;
  const organizationId = createEntityId();
  const operatorUid = 1002;
  const targetKey = randomBytes(32).toString("base64");
  const mfaKey = randomBytes(32);
  const admin = {
    organizationId,
    mfaKey,
    secret: targetKey,
    baseURL: "https://console.example.invalid",
  };
  vi.stubEnv("CONSOLE_ORIGIN", admin.baseURL);
  vi.stubEnv("CONSOLE_AUTH_MODE", "disabled");
  vi.stubEnv("CONSOLE_MFA_ENROLLMENT_ENABLED", "false");
  vi.stubEnv("CONSOLE_MFA_ENCRYPTION_KEY", mfaKey.toString("base64"));

  const id = createEntityId();
  const email = id + "@example.invalid";
  const recipient = createEntityId() + "@example.invalid";
  const password = randomBytes(12).toString("hex") + "Aa!";
  const seed = generateAdminMfaSecret();
  await db.insert(account).values({ id, role: "ADMIN", status: "ACTIVE" });
  await bootstrapConsoleAdminCredential(id, null, email, password);
  await db.insert(adminMfa).values({
    accountId: id,
    encryptedSecret: encryptAdminMfaSecret(id, seed, mfaKey),
    enabledAt: new Date().toISOString(),
    lastUsedStep: 1,
  });

  vi.useFakeTimers({ toFake: ["Date"] });
  const advance = () => vi.setSystemTime(Date.now() + 30000);
  const host = { organizationId, operatorUid };
  const recipientUid = 1003;
  const status = () =>
    executeAccess(db, target!, {
      ...host,
      action: { command: "bootstrap-status", apply: false },
    });
  const run = (action: unknown, input?: unknown) =>
    executeAccess(db, target!, { ...host, targetKey, action, private: input });
  const issue = (address: string) =>
    executeAccess(db, target!, {
      ...host,
      targetKey,
      action: { command: "first-super", apply: true },
      recipient: address,
      credentials: { email, password, otp: generateSync({ secret: seed }) },
    });
  async function accept(command: "accept-first" | "accept-recovery", token: string) {
    const action = { command, apply: true, recipientUid, grantId: token.split(".")[0] };
    const recovery = command === "accept-recovery";
    const setup = await run(action, { step: "begin", token, ...(recovery && { password }) });
    if (
      !setup.success ||
      !("secret" in setup) ||
      typeof setup.secret !== "string" ||
      !("signature" in setup) ||
      typeof setup.signature !== "string"
    )
      throw new Error("Expected MFA setup");
    const { secret, signature } = setup;
    const complete = () =>
      run(action, {
        step: "complete",
        token,
        secret,
        signature,
        otp: generateSync({ secret }),
        ...(!recovery && { password }),
      });
    await expect(complete()).resolves.toEqual({ success: true });
    await expect(complete()).rejects.toThrow();
    return secret;
  }
  async function login(secret: string) {
    const line = await beginConsoleLogin(admin, recipient, password);
    const challenge = line.slice(line.indexOf("=") + 1).split(";")[0]!;
    const session = await completeConsoleLogin(admin, challenge, generateSync({ secret }));
    return session.split(";")[0]!;
  }
  const authorize = createConsoleRequestAuthorization(admin);
  await expect(status()).resolves.toEqual({ success: true, state: "new" });
  const token = issuedToken(await issue(recipient));
  await expect(status()).resolves.toEqual({ success: true, state: "pending" });
  const original = await accept("accept-first", token);
  await expect(status()).resolves.toEqual({ success: true, state: "registered" });
  advance();
  await expect(issue(createEntityId() + "@example.invalid")).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  const cookie = await login(original);
  const { context } = await authorize(cookie);
  const accountId = context.user.id;
  expect(context.ability.can("manage", "all")).toBe(true);

  const check = {
    organizationId,
    operatorUid,
    action: { command: "auth-cutover", mode: "cutover", apply: false },
  };
  vi.stubEnv("CONSOLE_AUTH_MODE", "better-auth");
  await expect(executeAccess(db, target!, check)).rejects.toThrow("INVALID_REQUEST");
  vi.stubEnv("CONSOLE_AUTH_MODE", "disabled");
  await expect(executeAccess(db, target!, check)).resolves.toMatchObject({
    success: true,
    applied: false,
    superReady: true,
  });
  advance();
  const role = "editor";
  const prepared = await run(
    {
      command: "prepare-role",
      apply: true,
      recipientUid,
      role,
      permission: { HomeCarousel: ["read"] },
    },
    { step: "role", email: recipient, password, otp: generateSync({ secret: original }) },
  );
  if (!prepared.success || !("roleId" in prepared) || typeof prepared.roleId !== "string")
    throw new Error("Expected a prepared role");
  const transfer = (organization: string) =>
    run({
      command: "admin-transfer",
      apply: false,
      plan: {
        operatorId: id,
        operatorVersion: 1,
        requestId: createEntityId(),
        assignments: [
          {
            accountId: id,
            mfaVersion: 1,
            organizationId: organization,
            role,
            roleId: prepared.roleId,
          },
        ],
      },
    });
  await expect(transfer(createEntityId())).rejects.toThrow("INVALID_REQUEST");
  await expect(transfer(organizationId)).resolves.toMatchObject({
    success: true,
    ready: 1,
    skipped: 0,
  });

  const requestId = createEntityId();
  const action = {
    command: "admin-recovery",
    apply: true,
    accountId,
    expectedVersion: 1,
    requestId,
    identityVerified: true,
  };
  const events = () =>
    db.select().from(consoleAdminEvent).where(eq(consoleAdminEvent.recoveryRequestId, requestId));
  await expect(run({ ...action, identityVerified: false })).rejects.toThrow("INVALID_REQUEST");
  await expect(run({ ...action, operatorUid: 1003 })).rejects.toThrow("INVALID_REQUEST");
  await expect(run({ ...action, expectedVersion: 2 })).rejects.toThrow();
  await expect(events()).resolves.toHaveLength(0);
  const proof = issuedToken(await run(action));
  const audit = await events();
  expect(audit).toMatchObject([
    {
      action: "issueRecovery",
      organizationId,
      targetId: accountId,
      operatorUid,
      actorId: null,
    },
  ]);
  await expect(authorize(cookie)).resolves.toMatchObject({ mfaVersion: 1 });
  const replacement = await accept("accept-recovery", proof);
  const denied = { code: "UNAUTHENTICATED" };
  await expect(authorize(cookie)).rejects.toMatchObject(denied);
  // 서로 다른 인증기의 6자리 코드가 같은 허용 구간에 우연히 겹치지 않게 한다.
  expect(replacement === original).toBe(false);
  advance();
  if (
    verifyAdminMfaTotp(
      replacement,
      generateSync({ secret: original }),
      Math.floor(Date.now() / 1000),
    ) !== null
  )
    advance();
  await expect(login(original)).rejects.toMatchObject(denied);
  await expect(authorize(await login(replacement))).resolves.toMatchObject({
    context: { user: { id: accountId } },
    mfaVersion: 2,
  });
  const completed = await events();
  expect(completed.map((event) => event.action).sort()).toEqual(["issueRecovery", "recover"]);
  for (const value of [proof, token, targetKey, seed, password, original, replacement]) {
    expect(JSON.stringify(completed).includes(value)).toBe(false);
  }
}, 30000);
