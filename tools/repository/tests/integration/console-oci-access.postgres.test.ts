import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { generateSync } from "otplib";
import { afterAll, expect, test, vi } from "vitest";

import { encryptAdminMfaSecret } from "@oioi-bwg/server/auth/admin-mfa-crypto";
import { generateAdminMfaSecret } from "@oioi-bwg/server/auth/admin-mfa-totp";
import { getDatabase } from "@oioi-bwg/server/db";
import { createEntityId } from "@oioi-bwg/server/db/entity-id";
import { account, adminMfa, consoleAdminEvent } from "@oioi-bwg/server/db/schema";
import { bootstrapConsoleAdminCredential } from "@oioi-bwg/server/services/console-admin-bootstrap-service";
import {
  beginAdminEnrollment,
  completeAdminEnrollment,
} from "@oioi-bwg/server/services/console-admin-enrollment";
import { beginAdminRecovery } from "@oioi-bwg/server/services/console-admin-recovery";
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

  const run = (action: unknown) =>
    executeAccess(db, target!, { organizationId, operatorUid, targetKey, action });
  const issued = await executeAccess(db, target!, {
    organizationId,
    operatorUid,
    targetKey,
    action: { command: "first-super", apply: true },
    recipient,
    credentials: { email, password, otp: generateSync({ secret: seed }) },
  });
  const token = issuedToken(issued);
  const enrollment = await beginAdminEnrollment(admin, token);
  const { accountId } = await completeAdminEnrollment(admin, token, {
    ...enrollment,
    password,
    otp: generateSync({ secret: enrollment.secret }),
  });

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
  await expect(
    run({
      command: "admin-transfer",
      apply: false,
      plan: {
        operatorId: id,
        operatorVersion: 1,
        requestId: createEntityId(),
        assignments: [
          {
            accountId,
            mfaVersion: 1,
            organizationId: createEntityId(),
            role: "editor",
            roleId: createEntityId(),
          },
        ],
      },
    }),
  ).rejects.toThrow("INVALID_REQUEST");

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
  const setup = await beginAdminRecovery(admin, proof, password);
  expect(Boolean(setup.secret)).toBe(true);
  for (const value of [proof, token, targetKey, seed, password, setup.secret]) {
    expect(JSON.stringify(audit).includes(value)).toBe(false);
  }
});
