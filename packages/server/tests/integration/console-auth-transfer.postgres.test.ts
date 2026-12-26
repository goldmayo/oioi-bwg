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
  consoleAdminEvent,
  consoleAdminRegistration,
  consoleAuthSchema as tables,
  consoleAuthTransfer,
  passwordCredential,
} from "../../src/db/schema";
import * as adminRepo from "../../src/repositories/console-admin-repository";
import * as auditRepo from "../../src/repositories/console-audit-repository";
import * as repo from "../../src/repositories/console-auth-transfer-repository";
import { consoleAuthCutover } from "../../src/services/console-auth-cutover-service";
import {
  preflightConsoleAdmin,
  transferConsoleAdmin,
} from "../../src/services/console-auth-transfer-service";
import {
  beginAdminRecovery,
  completeAdminRecovery,
  issueAdminRecovery,
} from "../../src/services/console-admin-recovery";
import { beginConsoleLogin, completeConsoleLogin } from "../../src/services/console-login-service";
import { authenticateConsoleMfa } from "../../src/services/console-mfa-service";
import {
  changeConsoleAccountAccess,
  resetConsoleMfa,
} from "../../src/services/console-mfa-revocation-service";
import { createConsoleRequestAuthorization } from "../../src/services/console-request-authorization";

const url = new URL(process.env.DATABASE_URL ?? "http://invalid");
if (
  !["postgres:", "postgresql:"].includes(url.protocol) ||
  url.search ||
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  !/^\/oioi_m7_test_[a-z0-9_]+$/.test(url.pathname)
)
  throw new Error("Refusing non-isolated database");
const db = getDatabase();
const loginConfig = {
  baseURL: "http://localhost:3001",
  secret: randomBytes(32).toString("hex"),
};
const auth = betterAuth({
  ...loginConfig,
  advanced: { database: { generateId: createEntityId } },
  database: drizzleAdapter(db, { provider: "pg", schema: tables }),
  emailAndPassword: { enabled: true, disableSignUp: true, password: consolePassword },
  plugins: [twoFactor()],
});
const password = randomBytes(16).toString("hex");
const passwordHash = consolePassword.hash(password);
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
afterAll(() => db.$client.end());

async function fixture(organization: "delegated" | "new" | "empty" = "delegated") {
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
  if (organization !== "new")
    await db
      .insert(tables.organization)
      .values({ id: organizationId, slug: organizationId, name: "test" });
  if (organization === "delegated")
    await db
      .insert(tables.organizationRole)
      .values({ id: roleId, organizationId, role, permission: '{"HomeCarousel":["read"]}' });
  return { assignment, keys, secret, email, accountId };
}

async function firstSuper(organization: "new" | "empty") {
  const source = await fixture(organization);
  return {
    ...source,
    assignment: { ...source.assignment, role: "super_admin" as const, roleId: null },
  };
}

async function loginChallenge(config: Parameters<typeof beginConsoleLogin>[0], email: string) {
  const line = await beginConsoleLogin(config, email, password);
  return line.slice(line.indexOf("=") + 1).split(";")[0]!;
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

test("본인을 최초 슈퍼관리자로 이전하고 전환 중단 후 기존 인증기로 다시 로그인한다", async () => {
  const { assignment, keys, accountId, email, secret } = await firstSuper("new");
  const { organizationId, requestId } = assignment;
  const config = { ...loginConfig, organizationId, mfaKey: keys.sourceKey };
  const authorize = createConsoleRequestAuthorization(config);
  const database = { name: url.pathname.slice(1), role: url.username, serverStartedAt: "test" };
  async function apply(mode: "cutover" | "abort") {
    const request = { organizationId, database, mode, operatorUid: 1234 };
    const plan = await consoleAuthCutover(db, request);
    if (!("confirm" in plan) || !plan.confirm) throw new Error("전환 준비 실패");
    const result = await consoleAuthCutover(db, { ...request, confirmation: plan.confirm });
    expect(result).toMatchObject({ applied: true, superReady: true });
  }
  async function login() {
    const challenge = await loginChallenge(config, email);
    const session = await completeConsoleLogin(config, challenge, generateSync({ secret }));
    const cookie = session.split(";")[0]!;
    const { context } = await authorize(cookie);
    expect(context.user.id).toBe(accountId);
    expect(context.ability.can("manage", "all")).toBe(true);
    return cookie;
  }

  vi.useFakeTimers({ toFake: ["Date"] });
  expect(await preflightConsoleAdmin(assignment, keys)).toBe("ready");
  expect(await db.$count(tables.organization, eq(tables.organization.id, organizationId))).toBe(0);
  expect(await transferConsoleAdmin(assignment, keys)).toBe("transferred");
  await apply("cutover");
  const original = await login();
  const audit = vi.spyOn(auditRepo, "insertConsoleAudit").mockRejectedValueOnce(new Error("audit"));
  await expect(apply("abort")).rejects.toThrow("audit");
  expect((await authorize(original)).context.user.id).toBe(accountId);
  await apply("abort");
  expect(audit).toHaveBeenCalledTimes(2);
  await expect(authorize(original)).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  expect(await preflightConsoleAdmin(assignment, keys)).toBe("skipped");
  expect(await transferConsoleAdmin(assignment, keys)).toBe("skipped");
  await apply("cutover");
  expect(audit).toHaveBeenCalledTimes(2);
  audit.mockRestore();
  vi.setSystemTime(Date.now() + 30000);
  await login();
  const events = await db
    .select()
    .from(consoleAdminEvent)
    .where(eq(consoleAdminEvent.organizationId, organizationId));
  expect(events).toMatchObject([
    { id: requestId, action: "bootstrap", actorId: accountId, targetId: accountId },
  ]);
});

test("빈 조직을 선점한 본인 외의 계정이나 다른 요청으로는 최초 지정을 반복할 수 없다", async () => {
  const { assignment, keys } = await firstSuper("empty");
  const other = await firstSuper("new");
  const rival = { ...other.assignment, organizationId: assignment.organizationId };
  await expect(
    preflightConsoleAdmin({ ...assignment, roleId: createEntityId() }, keys),
  ).rejects.toThrow("INVALID_ASSIGNMENT");
  await expect(
    preflightConsoleAdmin({ ...assignment, operatorVersion: assignment.mfaVersion + 1 }, keys),
  ).rejects.toThrow("INVALID_ASSIGNMENT");
  await expect(
    preflightConsoleAdmin({ ...assignment, operatorId: other.accountId }, keys),
  ).rejects.toThrow("INVALID_ASSIGNMENT");
  expect(await preflightConsoleAdmin(rival, other.keys)).toBe("ready");
  expect(await transferConsoleAdmin(assignment, keys)).toBe("transferred");
  await expect(transferConsoleAdmin(rival, other.keys)).rejects.toThrow("TRANSFER_CONFLICT");
  await expect(
    preflightConsoleAdmin({ ...assignment, requestId: createEntityId() }, keys),
  ).rejects.toThrow("TRANSFER_CONFLICT");
  expect(await db.$count(tables.user, eq(tables.user.id, other.accountId))).toBe(0);
});

test("최초 지정 감사 기록이 실패하면 조직과 등록을 롤백하고 기존 인증을 보존한다", async () => {
  const { assignment, keys, accountId, email, secret } = await firstSuper("new");
  const audit = vi.spyOn(adminRepo, "recordAdminEvent").mockRejectedValueOnce(new Error("audit"));
  await expect(transferConsoleAdmin(assignment, keys)).rejects.toThrow("TRANSFER_WRITE_FAILED");
  expect(audit).toHaveBeenCalledOnce();
  expect(
    await db.$count(tables.organization, eq(tables.organization.id, assignment.organizationId)),
  ).toBe(0);
  expect(await db.$count(tables.user, eq(tables.user.id, accountId))).toBe(0);
  expect(
    await db.$count(consoleAdminRegistration, eq(consoleAdminRegistration.accountId, accountId)),
  ).toBe(0);
  await expect(
    authenticateConsoleMfa(email, password, generateSync({ secret }), keys.sourceKey),
  ).resolves.toMatchObject({ id: accountId, mfaVersion: 3 });
  expect(await preflightConsoleAdmin(assignment, keys)).toBe("ready");
});

test("이전한 계정을 정지·복구해도 과거 세션과 OTP는 재사용할 수 없고 위임 범위는 유지된다", async () => {
  const { assignment, keys, email, secret, accountId } = await fixture();
  const config = {
    ...loginConfig,
    organizationId: assignment.organizationId,
    mfaKey: keys.sourceKey,
  };
  vi.useFakeTimers({ toFake: ["Date"] });
  const oldCode = generateSync({ secret });
  await expect(
    authenticateConsoleMfa(email, password, oldCode, keys.sourceKey),
  ).resolves.toMatchObject({ id: accountId, mfaVersion: 3 });
  await transferConsoleAdmin(assignment, keys);
  const authorize = createConsoleRequestAuthorization(config);
  const denied = { code: "UNAUTHENTICATED" };
  const step = () => Math.floor(Date.now() / 30000);
  const advance = () => vi.setSystemTime(Date.now() + 30000);
  async function expectFactor(version: number) {
    const [factor] = await db
      .select({ version: adminMfa.version, lastUsedStep: adminMfa.lastUsedStep })
      .from(adminMfa)
      .where(eq(adminMfa.accountId, accountId));
    expect(factor).toEqual({ version, lastUsedStep: step() });
  }
  const challenge = () => loginChallenge(config, email);
  async function login(seed: string, version: number) {
    const session = await completeConsoleLogin(
      config,
      await challenge(),
      generateSync({ secret: seed }),
    );
    const cookie = session.split(";")[0]!;
    const { context, mfaVersion } = await authorize(cookie);
    expect(context.user.id).toBe(accountId);
    expect(mfaVersion).toBe(version);
    expect(context.ability.can("read", "HomeCarousel")).toBe(true);
    expect(context.ability.can("update", "HomeCarousel")).toBe(false);
    expect(context.ability.can("manage", "all")).toBe(false);
    return cookie;
  }

  await expectFactor(3);
  await expect(completeConsoleLogin(config, await challenge(), oldCode)).rejects.toMatchObject(
    denied,
  );
  advance();
  const original = await login(secret, 3);
  const pending = await challenge();
  const active = { role: "ADMIN", status: "ACTIVE" } as const;
  const suspended = { role: "ADMIN", status: "SUSPENDED" } as const;
  await changeConsoleAccountAccess(accountId, { ...active, version: 3 }, suspended);
  expect(await db.$count(tables.session, eq(tables.session.userId, accountId))).toBe(0);
  await expect(challenge()).rejects.toMatchObject(denied);
  await changeConsoleAccountAccess(accountId, { ...suspended, version: 4 }, active);
  await expectFactor(5);
  await expect(authorize(original)).rejects.toMatchObject(denied);
  await expect(
    completeConsoleLogin(config, await challenge(), generateSync({ secret })),
  ).rejects.toMatchObject(denied);
  advance();
  await expect(
    completeConsoleLogin(config, pending, generateSync({ secret })),
  ).rejects.toMatchObject(denied);
  const restored = await login(secret, 5);

  let token = "";
  await issueAdminRecovery(
    config,
    { accountId, expectedVersion: 5, requestId: createEntityId(), operatorUid: 1000 },
    async (value) => {
      token = value;
    },
  );
  const setup = await beginAdminRecovery(config, token, password);
  advance();
  await completeAdminRecovery(config, token, {
    ...setup,
    otp: generateSync({ secret: setup.secret }),
  });
  await expectFactor(6);
  await expect(authorize(restored)).rejects.toMatchObject(denied);
  await expect(preflightConsoleAdmin(assignment, keys)).rejects.toThrow("INELIGIBLE_ACCOUNT");
  advance();
  await login(setup.secret, 6);
  await expectFactor(6);
  expect(await db.$count(consoleAuthTransfer, eq(consoleAuthTransfer.accountId, accountId))).toBe(
    1,
  );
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
  const wrongKey = { ...keys, targetKey: randomBytes(32).toString("base64") };
  await expect(transferConsoleAdmin(assignment, wrongKey)).rejects.toThrow("INVALID_CREDENTIAL");
  expect(await preflightConsoleAdmin(assignment, keys)).toBe("skipped");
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
