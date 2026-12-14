import { randomBytes } from "node:crypto";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { twoFactor } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import { generateSync } from "otplib";
import { afterAll, afterEach, expect, test, vi } from "vitest";

import { encryptAdminMfaSecret } from "../../src/auth/admin-mfa-crypto";
import { generateAdminMfaSecret } from "../../src/auth/admin-mfa-totp";
import { consolePassword } from "../../src/auth/console-credential-migration";
import { getDatabase } from "../../src/db";
import { createEntityId } from "../../src/db/entity-id";
import {
  account,
  adminMfa,
  consoleAuthSchema as tables,
  consoleAuthTransfer,
  passwordCredential,
} from "../../src/db/schema";
import * as repo from "../../src/repositories/console-auth-transfer-repository";
import {
  preflightConsoleAdmin,
  transferConsoleAdmin,
} from "../../src/services/console-auth-transfer-service";
import { resetConsoleMfa } from "../../src/services/console-mfa-revocation-service";

const url = new URL(process.env.DATABASE_URL ?? "http://invalid");
if (
  !["postgres:", "postgresql:"].includes(url.protocol) ||
  url.search ||
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  !/^\/oioi_m7_test_[a-z0-9_]+$/.test(url.pathname)
)
  throw new Error("Refusing non-isolated database");
const db = getDatabase();
const auth = betterAuth({
  baseURL: "http://localhost:3001",
  secret: randomBytes(32).toString("hex"),
  advanced: { database: { generateId: createEntityId } },
  database: drizzleAdapter(db, { provider: "pg", schema: tables }),
  emailAndPassword: { enabled: true, disableSignUp: true, password: consolePassword },
  plugins: [twoFactor()],
});
const password = randomBytes(16).toString("hex");
const passwordHash = consolePassword.hash(password);
afterEach(() => vi.restoreAllMocks());
afterAll(() => db.$client.end());

async function fixture() {
  const accountId = createEntityId();
  const organizationId = createEntityId();
  const roleId = createEntityId();
  const role = "editor";
  const assignment = {
    accountId,
    organizationId,
    role,
    roleId,
    operatorId: accountId,
    operatorVersion: 3,
    requestId: createEntityId(),
    mfaVersion: 3,
  };
  const email = accountId + "@example.invalid";
  const now = new Date().toISOString();
  const secret = generateAdminMfaSecret();
  const keys = { sourceKey: randomBytes(32), targetKey: (await auth.$context).secretConfig };
  await db.insert(account).values({ id: accountId, role: "ADMIN", status: "ACTIVE" });
  await db.insert(passwordCredential).values({
    accountId,
    email,
    passwordHash: await passwordHash,
    emailVerifiedAt: now,
    passwordChangedAt: now,
  });
  await db.insert(adminMfa).values({
    accountId,
    version: 3,
    enabledAt: now,
    lastUsedStep: 1,
    encryptedSecret: encryptAdminMfaSecret(accountId, secret, keys.sourceKey),
  });
  await db
    .insert(tables.organization)
    .values({ id: organizationId, slug: organizationId, name: "test" });
  await db
    .insert(tables.organizationRole)
    .values({ id: roleId, organizationId, role, permission: '{"HomeCarousel":["read"]}' });
  return { assignment, keys, secret, email, accountId };
}

function cookies(headers: Headers) {
  return new Headers({
    cookie: headers
      .getSetCookie()
      .map((line) => line.split(";")[0])
      .join("; "),
  });
}

test("동시 요청 시 한 번만 이전하고 기존 비밀번호와 TOTP로 로그인한다", async () => {
  const { assignment, keys, secret, email, accountId: id } = await fixture();
  const migrate = () => transferConsoleAdmin(assignment, keys);
  expect((await Promise.all([migrate(), migrate()])).sort()).toEqual(["skipped", "transferred"]);
  const challenge = await auth.api.signInEmail({ body: { email, password }, returnHeaders: true });
  const login = await auth.api.verifyTOTP({
    headers: cookies(challenge.headers),
    body: { code: generateSync({ secret }) },
    returnHeaders: true,
  });
  const headers = cookies(login.headers);
  const session = await auth.api.getSession({ headers });
  expect(session?.user.id).toBe(id);
  await expect(
    db.delete(consoleAuthTransfer).where(eq(consoleAuthTransfer.accountId, id)),
  ).rejects.toMatchObject({ cause: { code: "42501" } });
});

test("이전 기록까지 쓴 뒤 실패하면 원본을 보존하고 재시도할 수 있다", async () => {
  const { assignment, keys, accountId: id } = await fixture();
  const before = await repo.readTransferSource(db, id);
  const insert = repo.insertConsoleTransfer;
  vi.spyOn(repo, "insertConsoleTransfer").mockImplementationOnce(async (...args) => {
    await insert(...args);
    throw new Error("sensitive database error");
  });
  await expect(transferConsoleAdmin(assignment, keys)).rejects.toThrow(/^TRANSFER_WRITE_FAILED$/);
  expect(await db.$count(tables.user, eq(tables.user.id, id))).toBe(0);
  expect(await db.$count(consoleAuthTransfer, eq(consoleAuthTransfer.accountId, id))).toBe(0);
  expect(await repo.readTransferSource(db, id)).toEqual(before);
  expect(await transferConsoleAdmin(assignment, keys)).toBe("transferred");
  await db.update(tables.member).set({ role: "other" }).where(eq(tables.member.userId, id));
  await expect(transferConsoleAdmin(assignment, keys)).rejects.toThrow("TRANSFER_CONFLICT");
});

test("사전 확인 후 MFA가 회수되면 이전을 중단한다", async () => {
  const { assignment, keys, accountId: id } = await fixture();
  await expect(transferConsoleAdmin({ ...assignment, role: "owner" }, keys)).rejects.toThrow(
    "INVALID_ROLE",
  );
  await expect(
    transferConsoleAdmin(assignment, { ...keys, sourceKey: randomBytes(32) }),
  ).rejects.toThrow("INVALID_CREDENTIAL");
  const read = repo.readTransferSource;
  vi.spyOn(repo, "readTransferSource").mockImplementationOnce(async (executor, userId) => {
    const result = await read(executor, userId);
    await resetConsoleMfa(id, 3);
    return result;
  });
  await expect(transferConsoleAdmin(assignment, keys)).rejects.toThrow("SOURCE_CHANGED");
  expect(await db.$count(tables.user, eq(tables.user.id, id))).toBe(0);
});

test("이미 다른 사용자가 점유한 이메일을 덮어쓰지 않는다", async () => {
  const { assignment, keys, accountId: id, email } = await fixture();
  const owner = createEntityId();
  await db.insert(account).values({ id: owner, role: "USER", status: "ACTIVE" });
  await db.insert(tables.user).values({ id: owner, email, name: owner });
  await expect(preflightConsoleAdmin(assignment, keys)).rejects.toThrow("TRANSFER_CONFLICT");
  await expect(transferConsoleAdmin(assignment, keys)).rejects.toThrow(/^TRANSFER_WRITE_FAILED$/);
  expect(await db.$count(tables.user, eq(tables.user.id, owner))).toBe(1);
  expect(await db.$count(consoleAuthTransfer, eq(consoleAuthTransfer.accountId, id))).toBe(0);
});

test("사전 점검 이후 운영자 MFA가 회수되면 대상 계정도 이전하지 않는다", async () => {
  const operator = await fixture();
  const { assignment, keys, accountId } = await fixture();
  const approved = { ...assignment, operatorId: operator.accountId };
  expect(await preflightConsoleAdmin(approved, keys)).toBe("ready");
  await resetConsoleMfa(operator.accountId, 3);
  await expect(transferConsoleAdmin(approved, keys)).rejects.toThrow("OPERATOR_REJECTED");
  expect(await db.$count(tables.user, eq(tables.user.id, accountId))).toBe(0);
});
