import { randomBytes } from "node:crypto";

import { entityIdSchema } from "@oioi-bwg/contracts/entity-id";
import argon2 from "argon2";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { symmetricEncrypt } from "better-auth/crypto";
import { twoFactor } from "better-auth/plugins";
import { count, eq } from "drizzle-orm";
import { boolean, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/postgres-js";
import { generateSync } from "otplib";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";

import { encryptAdminMfaSecret } from "../../src/auth/admin-mfa-crypto";
import { generateAdminMfaSecret, verifyAdminMfaTotp } from "../../src/auth/admin-mfa-totp";
import { consolePassword, reencryptConsoleTotp } from "../../src/auth/console-credential-migration";
import type { DbExecutor } from "../../src/db";
import { createEntityId } from "../../src/db/entity-id";
import * as schema from "../../src/db/schema";
import { consumeAdminMfaStep } from "../../src/repositories/admin-mfa-repository";

const url = new URL(process.env.DATABASE_URL ?? "http://invalid");
if (
  !["postgres:", "postgresql:"].includes(url.protocol) ||
  !["127.0.0.1", "localhost"].includes(url.hostname) ||
  !/^\/oioi_m7_test_[a-z0-9_]+$/.test(url.pathname) ||
  url.search
) {
  throw new Error("Refusing non-isolated credential migration database");
}
const client = postgres(url.toString(), { max: 1, connection: { statement_timeout: 5000 } });
const db = drizzle(client, { schema });

// Better Auth의 account는 로그인 수단이다. 서비스의 account 테이블과 구분한다.
const dates = () => ({ createdAt: timestamp(), updatedAt: timestamp() });
const tables = {
  user: pgTable("compat_user", {
    id: uuid().primaryKey(),
    name: text(),
    email: text(),
    emailVerified: boolean(),
    image: text(),
    twoFactorEnabled: boolean(),
    ...dates(),
  }),
  account: pgTable("compat_credential", {
    id: uuid().primaryKey(),
    userId: uuid(),
    accountId: text(),
    providerId: text(),
    password: text(),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: timestamp(),
    refreshTokenExpiresAt: timestamp(),
    scope: text(),
    ...dates(),
  }),
  session: pgTable("compat_session", {
    id: uuid().primaryKey(),
    token: text(),
    userId: uuid(),
    expiresAt: timestamp(),
    ipAddress: text(),
    userAgent: text(),
    ...dates(),
  }),
  verification: pgTable("compat_verification", {
    id: uuid().primaryKey(),
    identifier: text(),
    value: text(),
    expiresAt: timestamp(),
    ...dates(),
  }),
  twoFactor: pgTable("compat_totp", {
    id: uuid().primaryKey(),
    userId: uuid(),
    secret: text(),
    backupCodes: text(),
    verified: boolean(),
    failedVerificationCount: integer(),
    lockedUntil: timestamp(),
  }),
};
const authSecret = randomBytes(32).toString("hex");
function authFor(executor: DbExecutor) {
  return betterAuth({
    baseURL: "http://localhost:3001",
    secret: authSecret,
    database: drizzleAdapter(executor, { provider: "pg", schema: tables, transaction: false }),
    advanced: { database: { generateId: createEntityId } },
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      requireEmailVerification: true,
      password: consolePassword,
    },
    plugins: [twoFactor()],
    logger: { disabled: true },
  });
}
const auth = authFor(db);

const id = createEntityId();
const email = `compat-${id}@example.invalid`;
const password = randomBytes(12).toString("hex") + "Ab1!";
const sourceKey = randomBytes(32);
const secret = generateAdminMfaSecret();
const epoch = Math.floor(Date.now() / 30_000) * 30 + 10;
const step = Math.floor(epoch / 30);
const code = generateSync({ secret, epoch, period: 30, digits: 6, algorithm: "sha1" });
const now = new Date(epoch * 1000).toISOString();
const mfa = {
  accountId: id,
  version: 7,
  enabledAt: now,
  lastUsedStep: step - 1,
  encryptedSecret: encryptAdminMfaSecret(id, secret, sourceKey),
};

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(epoch * 1000);
  await client`create temporary table compat_user (id uuid primary key, name text, email text unique,
    "emailVerified" boolean, image text, "twoFactorEnabled" boolean, "createdAt" timestamp, "updatedAt" timestamp)`;
  await client`create temporary table compat_credential (id uuid primary key, "userId" uuid references compat_user,
    "accountId" text, "providerId" text, password text, "accessToken" text, "refreshToken" text,
    "idToken" text, "accessTokenExpiresAt" timestamp, "refreshTokenExpiresAt" timestamp, scope text,
    "createdAt" timestamp, "updatedAt" timestamp, unique ("providerId", "accountId"))`;
  await client`create temporary table compat_session (id uuid primary key, token text unique,
    "userId" uuid references compat_user, "expiresAt" timestamp, "createdAt" timestamp,
    "updatedAt" timestamp, "ipAddress" text, "userAgent" text)`;
  await client`create temporary table compat_verification (id uuid primary key, identifier text, value text,
    "expiresAt" timestamp, "createdAt" timestamp, "updatedAt" timestamp)`;
  await client`create temporary table compat_totp (id uuid primary key, "userId" uuid unique references compat_user,
    secret text, "backupCodes" text, verified boolean, "failedVerificationCount" integer default 0, "lockedUntil" timestamp)`;

  await db.insert(schema.account).values({ id, status: "ACTIVE", role: "ADMIN" });
  const [credential] = await db
    .insert(schema.passwordCredential)
    .values({
      accountId: id,
      email,
      passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
      emailVerifiedAt: now,
      passwordChangedAt: now,
    })
    .returning();
  const [stored] = await db.insert(schema.adminMfa).values(mfa).returning();
  if (!credential || !stored) throw new Error("Missing source credential");
  const key = (await auth.$context).secretConfig;
  await db.insert(tables.user).values({
    id: entityIdSchema.parse(credential.accountId),
    name: "fixture",
    email: credential.email,
    emailVerified: Boolean(credential.emailVerifiedAt),
    twoFactorEnabled: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  await db.insert(tables.account).values({
    id: createEntityId(),
    accountId: credential.accountId,
    userId: credential.accountId,
    providerId: "credential",
    password: credential.passwordHash,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  await db.insert(tables.twoFactor).values({
    id: createEntityId(),
    userId: stored.accountId,
    verified: true,
    secret: await reencryptConsoleTotp(stored, sourceKey, key),
    backupCodes: await symmetricEncrypt({ key, data: "[]" }),
  });
});

beforeEach(async () => {
  await db.delete(tables.session);
  await db
    .update(schema.adminMfa)
    .set({ lastUsedStep: mfa.lastUsedStep, version: mfa.version })
    .where(eq(schema.adminMfa.accountId, id));
});

afterAll(async () => {
  vi.useRealTimers();
  try {
    await db.delete(schema.adminMfa).where(eq(schema.adminMfa.accountId, id));
    await db.delete(schema.passwordCredential).where(eq(schema.passwordCredential.accountId, id));
    await db.delete(schema.account).where(eq(schema.account.id, id));
  } finally {
    await client.end();
  }
});

async function challenge() {
  const result = await auth.api.signInEmail({ body: { email, password }, returnHeaders: true });
  expect("twoFactorRedirect" in result.response && result.response.twoFactorRedirect).toBe(true);
  const cookie = result.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  const headers = new Headers({ cookie });
  expect(Boolean(await auth.api.getSession({ headers }))).toBe(false);
  return headers;
}

const sessionCount = async (executor: DbExecutor) =>
  (await executor.select({ value: count() }).from(tables.session))[0]!.value;

// 실제 로그인 전환 전의 성공 경로 검증이다. 실패 횟수·잠금 저장은 별도 검증 대상이다.
async function completeLogin(headers: Headers) {
  const matched = verifyAdminMfaTotp(secret, code, epoch, mfa.lastUsedStep);
  if (matched === null) throw new Error("Expected valid source TOTP");
  return db.transaction(async (tx) => {
    const login = await authFor(tx).api.verifyTOTP({ headers, body: { code } });
    expect(await sessionCount(tx)).toBe(1);
    const userId = entityIdSchema.parse(login.user.id);
    if (userId !== mfa.accountId) throw new Error("MFA identity mismatch");
    const consumed = await consumeAdminMfaStep(tx, mfa, matched, now);
    if (consumed.length !== 1) throw new Error("MFA state changed");
    return userId;
  });
}

test("틀린 비밀번호, 손상된 해시와 다른 알고리즘은 거부한다", async () => {
  await expect(
    auth.api.signInEmail({ body: { email, password: password + "!" } }),
  ).rejects.toMatchObject({ status: "UNAUTHORIZED" });
  for (const hash of ["$argon2id$broken", await argon2.hash(password, { type: argon2.argon2i })]) {
    expect(await consolePassword.verify({ hash, password })).toBe(false);
  }
});

test("틀린 TOTP로 세션이 생기지 않는다", async () => {
  const headers = await challenge();
  const wrong = ["000000", "111111", "222222", "333333"].find(
    (candidate) => verifyAdminMfaTotp(secret, candidate, epoch) === null,
  );
  if (!wrong) throw new Error("Expected an invalid TOTP");
  await expect(auth.api.verifyTOTP({ headers, body: { code: wrong } })).rejects.toMatchObject({
    body: { code: "INVALID_CODE" },
  });
  expect(await sessionCount(db)).toBe(0);
});

test("활성 MFA만 원 계정의 키와 UUID로 변환한다", async () => {
  const key = (await auth.$context).secretConfig;
  for (const row of [
    { ...mfa, accountId: createEntityId() },
    { ...mfa, enabledAt: null, lastUsedStep: null },
    { ...mfa, encryptedSecret: null, enabledAt: null, lastUsedStep: null },
  ]) {
    await expect(reencryptConsoleTotp(row, sourceKey, key)).rejects.toThrow();
  }
  await expect(reencryptConsoleTotp(mfa, randomBytes(32), key)).rejects.toThrow();
});

test("기존 인증 앱 코드와 UUIDv7로 로그인하며 원본 해시를 보존한다", async () => {
  const headers = await challenge();
  expect(await completeLogin(headers)).toBe(id);
  const [session] = await db
    .select({ id: tables.session.id })
    .from(tables.session)
    .where(eq(tables.session.userId, id));
  expect(entityIdSchema.safeParse(session?.id).success).toBe(true);
  const matches = await db
    .select({ id: tables.account.userId })
    .from(schema.passwordCredential)
    .innerJoin(tables.account, eq(schema.passwordCredential.accountId, tables.account.userId))
    .where(eq(schema.passwordCredential.passwordHash, tables.account.password));
  expect(matches).toEqual([{ id }]);
  const [original] = await db
    .select()
    .from(schema.adminMfa)
    .where(eq(schema.adminMfa.accountId, id));
  expect(original?.version).toBe(mfa.version);
  expect(original?.lastUsedStep).toBe(step);
  expect(original?.encryptedSecret === mfa.encryptedSecret).toBe(true);
});

test.each(["used", "revoked"])(
  "AUTH-009 보호 조건이 바뀌면 미커밋 세션도 취소한다 (%s)",
  async (reason) => {
    const headers = await challenge();
    // 챌린지 후 다른 요청이 같은 step을 소모하거나 관리자가 접근을 회수한 경우를 재현한다.
    const condition = reason === "used" ? { lastUsedStep: step } : { version: mfa.version + 1 };
    await db.update(schema.adminMfa).set(condition).where(eq(schema.adminMfa.accountId, id));
    await expect(completeLogin(headers)).rejects.toThrow("MFA state changed");
    expect(await sessionCount(db)).toBe(0);
  },
);
