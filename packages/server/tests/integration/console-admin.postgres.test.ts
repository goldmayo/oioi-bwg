import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { generateSync } from "otplib";
import { afterAll, expect, test, vi } from "vitest";
import { encryptAdminMfaSecret } from "../../src/auth/admin-mfa-crypto";
import { generateAdminMfaSecret } from "../../src/auth/admin-mfa-totp";
import { consolePassword } from "../../src/auth/console-credential-migration";
import { getDatabase } from "../../src/db";
import { createEntityId } from "../../src/db/entity-id";
import {
  account,
  adminMfa,
  consoleAdminEvent,
  consoleAuthSchema as auth,
  passwordCredential,
} from "../../src/db/schema";
import * as repo from "../../src/repositories/console-admin-repository";
import { findConsolePasswordCredential } from "../../src/repositories/auth-repository";
import { findConsoleAuthorizationFacts } from "../../src/repositories/admin-mfa-repository";
import {
  issueFirstSuper,
  beginAdminEnrollment,
  completeAdminEnrollment,
} from "../../src/services/console-admin-enrollment";
import {
  changeConsoleAccountAccess,
  resetConsoleMfa,
} from "../../src/services/console-mfa-revocation-service";

const url = new URL(process.env.DATABASE_URL ?? "http://invalid");
if (
  !["postgres:", "postgresql:"].includes(url.protocol) ||
  url.search ||
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  !/^\/oioi_m7_test_[a-z0-9_]+$/.test(url.pathname)
)
  throw new Error("Refusing non-isolated database");
const db = getDatabase();
afterAll(() => db.$client.end());
const denied = { code: "FORBIDDEN" };
const password = randomBytes(10).toString("hex") + "Aa1!";
const hash = consolePassword.hash(password);
const address = () => createEntityId() + "@example.invalid";

async function setup() {
  const id = createEntityId(),
    email = address(),
    seed = generateAdminMfaSecret(),
    recipient = address();
  const config = {
    baseURL: "http://localhost:3001",
    organizationId: createEntityId(),
    secret: randomBytes(32).toString("hex"),
    mfaKey: randomBytes(32),
  };
  const now = new Date().toISOString();
  await db.insert(account).values({ id, role: "ADMIN", status: "ACTIVE" });
  await db.insert(passwordCredential).values({
    accountId: id,
    email,
    passwordHash: await hash,
    emailVerifiedAt: now,
    passwordChangedAt: now,
  });
  await db.insert(adminMfa).values({
    accountId: id,
    version: 1,
    lastUsedStep: 1,
    enabledAt: now,
    encryptedSecret: encryptAdminMfaSecret(id, seed, config.mfaKey),
  });
  let token = "";
  await issueFirstSuper(
    config,
    { email, password, otp: generateSync({ secret: seed }) },
    recipient,
    async (to, value) => {
      expect(to).toBe(recipient);
      token = value;
    },
  );
  const enroll = await beginAdminEnrollment(config, token);
  const finish = (otp = generateSync({ secret: enroll.secret })) =>
    completeAdminEnrollment(config, token, { ...enroll, password, otp });
  return { config, token, recipient, finish, seed: enroll.secret };
}

test("최초 등록의 링크·MFA·경합을 확인하고 기존 관리자 로그인과 마지막 슈퍼 회수를 막는다", async () => {
  const { config, token, recipient, finish } = await setup();
  await expect(beginAdminEnrollment(config, token + "x")).rejects.toMatchObject(denied);
  await expect(finish("invalid")).rejects.toMatchObject(denied);
  expect(await db.$count(auth.user, eq(auth.user.email, recipient))).toBe(0);
  const results = await Promise.allSettled([finish(), finish()]);
  expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  const id = results.find((r) => r.status === "fulfilled")!.value.accountId;
  await expect(beginAdminEnrollment(config, token)).rejects.toMatchObject(denied);
  expect(await findConsolePasswordCredential(db, recipient)).toBeUndefined();
  expect(await findConsoleAuthorizationFacts(db, id)).toBeUndefined();
  expect(await db.$count(consoleAdminEvent, eq(consoleAdminEvent.targetId, id))).toBe(1);
  await expect(resetConsoleMfa(id, 1)).rejects.toMatchObject(denied);
  await expect(
    changeConsoleAccountAccess(
      id,
      { role: "ADMIN", status: "ACTIVE", version: 1 },
      { role: "ADMIN", status: "SUSPENDED" },
    ),
  ).rejects.toMatchObject(denied);
});

test("감사 기록에 실패하면 계정과 등록 증명 소모를 함께 되돌린다", async () => {
  const { recipient, finish } = await setup();
  const spy = vi.spyOn(repo, "recordAdminEvent").mockRejectedValueOnce(new Error("private sql"));
  try {
    await expect(finish()).rejects.toThrow(/^CONSOLE_ADMIN_OPERATION_FAILED$/);
  } finally {
    spy.mockRestore();
  }
  expect(await db.$count(auth.user, eq(auth.user.email, recipient))).toBe(0);
  await finish();
});
