import { randomBytes } from "node:crypto";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { and, eq, inArray } from "drizzle-orm";
import { generateSync } from "otplib";
import { afterAll, afterEach, expect, test, vi } from "vitest";

import { auditAction } from "../../src/audit/console-actions";
import { encryptAdminMfaSecret } from "../../src/auth/admin-mfa-crypto";
import { generateAdminMfaSecret } from "../../src/auth/admin-mfa-totp";
import { consolePassword } from "../../src/auth/console-credential-migration";
import { getDatabase } from "../../src/db";
import { createEntityId } from "../../src/db/entity-id";
import {
  account,
  adminMfa,
  consoleAuditEvent,
  consoleAuthSchema as tables,
  passwordCredential,
  pushInstallation,
} from "../../src/db/schema";
import * as auditRepo from "../../src/repositories/console-audit-repository";
import * as repo from "../../src/repositories/console-login-repository";
import { transferConsoleAdmin } from "../../src/services/console-auth-transfer-service";
import {
  beginConsoleLogin,
  completeConsoleLogin,
  logoutConsoleAdmin,
  recordAuthJsLogin,
} from "../../src/services/console-login-service";
import { bindPushInstallation } from "../../src/repositories/push-installation-repository";
import {
  changeConsoleAccountAccess,
  hasCurrentConsoleMfa,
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
const password = randomBytes(16).toString("hex");
const hash = consolePassword.hash(password);
const denied = { code: "UNAUTHENTICATED" };
afterAll(() => db.$client.end());
afterEach(() => vi.restoreAllMocks());

function loginEvents(organizationId: string) {
  const e = consoleAuditEvent;
  return db
    .select({
      actorId: e.actorId,
      channel: e.channel,
      action: e.action,
      outcome: e.outcome,
      details: e.details,
    })
    .from(e)
    .where(
      and(
        eq(e.organizationId, organizationId),
        inArray(e.action, [auditAction.loginSucceeded, auditAction.authLimited]),
      ),
    );
}

test("기존 Auth.js 로그인은 조직을 추정하지 않고 성공한 계정과 방식만 기록한다", async () => {
  const actorId = createEntityId();
  await recordAuthJsLogin(actorId);
  const rows = await db
    .select()
    .from(consoleAuditEvent)
    .where(eq(consoleAuditEvent.actorId, actorId));
  expect(rows).toEqual([
    expect.objectContaining({
      actorId,
      organizationId: null,
      channel: "console",
      action: auditAction.loginSucceeded,
      outcome: "success",
      details: { method: "authJs" },
    }),
  ]);
});

async function fixture() {
  const id = createEntityId(),
    organizationId = createEntityId(),
    roleId = createEntityId();
  const config = {
    secret: randomBytes(32).toString("hex"),
    baseURL: "http://localhost:3001",
    organizationId,
    mfaKey: randomBytes(32),
  };
  const email = id + "@example.invalid",
    now = new Date().toISOString(),
    seed = generateAdminMfaSecret();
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
    version: 3,
    enabledAt: now,
    lastUsedStep: 1,
    encryptedSecret: encryptAdminMfaSecret(id, seed, config.mfaKey),
  });
  await db
    .insert(tables.organization)
    .values({ id: organizationId, name: "test", slug: organizationId });
  await db.insert(tables.organizationRole).values({
    id: roleId,
    organizationId,
    role: "editor",
    permission: '{"HomeCarousel":["read"]}',
  });
  const assignment = {
    accountId: id,
    organizationId,
    role: "editor",
    roleId,
    operatorId: id,
    operatorVersion: 3,
    requestId: createEntityId(),
    mfaVersion: 3,
  };
  await transferConsoleAdmin(assignment, { sourceKey: config.mfaKey, targetKey: config.secret });
  const start = async () => {
    const line = await beginConsoleLogin(config, email, password);
    expect(line).toContain("two_factor=");
    return line.slice(line.indexOf("=") + 1).split(";")[0]!;
  };
  const finish = (challenge: string, code = generateSync({ secret: seed })) =>
    completeConsoleLogin(config, challenge, code);
  const count = () => db.$count(tables.session, eq(tables.session.userId, id));
  const mfa = () => db.query.adminMfa.findFirst({ where: eq(adminMfa.accountId, id) });
  return { config, email, id, start, finish, count, mfa, seed };
}

test("챌린지 저장 후 오류가 나면 인증 데이터 전체를 되돌리고 내부 오류를 숨긴다", async () => {
  const { start, count } = await fixture();
  const before = await db.$count(tables.verification);
  const save = repo.saveLoginProof;
  vi.spyOn(repo, "saveLoginProof").mockImplementationOnce(async (...args) => {
    await save(...args);
    throw new Error("private proof");
  });
  await expect(start()).rejects.toThrow(/^CONSOLE_LOGIN_FAILED$/);
  expect(await count()).toBe(0);
  expect(await db.$count(tables.verification)).toBe(before);
});

test("비밀번호 단계에는 세션이 없고 TOTP 성공 시 실제 step, 조직과 MFA 버전이 함께 기록된다", async () => {
  const { config, email, id, start, finish, count, mfa, seed } = await fixture();
  await expect(beginConsoleLogin(config, email, "wrong")).rejects.toMatchObject(denied);
  const challenge = await start();
  expect(await count()).toBe(0);
  expect(await loginEvents(config.organizationId)).toEqual([]);
  const epoch = Math.floor(Date.now() / 1000);
  const line = await finish(challenge, generateSync({ secret: seed, epoch }));
  const auth = betterAuth({
    baseURL: config.baseURL,
    secret: config.secret,
    advanced: { cookiePrefix: "oioi-console" },
    database: drizzleAdapter(db, { provider: "pg", schema: tables }),
  });
  const headers = new Headers({ cookie: line.split(";")[0]! });
  const result = await auth.api.getSession({ headers, query: { disableRefresh: true } });
  expect(
    result!.session.expiresAt.getTime() - result!.session.createdAt.getTime(),
  ).toBeLessThanOrEqual(8 * 3600_000 + 1000);
  expect(result?.user.id).toBe(id);
  expect(await hasCurrentConsoleMfa(id, result!.session.id)).toBe(true);
  expect((await mfa())?.lastUsedStep).toBe(Math.floor(epoch / 30));
  const [row] = await db
    .select({ org: tables.session.activeOrganizationId })
    .from(tables.session)
    .where(eq(tables.session.userId, id));
  expect(row?.org).toBe(config.organizationId);
  await expect(finish(challenge)).rejects.toMatchObject(denied);
  await resetConsoleMfa(id, 3);
  expect(await auth.api.getSession({ headers })).toBeNull();
  expect(await loginEvents(config.organizationId)).toEqual([
    {
      actorId: id,
      channel: "console",
      action: auditAction.loginSucceeded,
      outcome: "success",
      details: { method: "betterAuth" },
    },
  ]);
});

test("로그아웃은 세션·진행 중 로그인·해당 브라우저의 푸시 등록을 함께 폐기한다", async () => {
  const { config, id, start, finish, count } = await fixture();
  const cookie = (await finish(await start())).split(";")[0]!;
  const pending = await start();
  const push = await bindPushInstallation(db, {
    fid: "c" + createEntityId().replaceAll("-", ""),
    accountId: id,
    mfaVersion: 3,
    expiresAt: new Date(Date.now() + 600000).toISOString(),
  });
  await logoutConsoleAdmin(config, cookie, push.id, pending);
  expect(await count()).toBe(0);
  const [row] = await db
    .select({ enabled: pushInstallation.enabled })
    .from(pushInstallation)
    .where(eq(pushInstallation.id, push.id));
  expect(row?.enabled).toBe(false);
  vi.spyOn(repo, "readLoginFacts");
  await expect(finish(pending)).rejects.toMatchObject(denied);
  expect(repo.readLoginFacts).not.toHaveBeenCalled();
});

test("서로 다른 두 챌린지가 같은 TOTP로 경합해도 세션은 하나만 커밋된다", async () => {
  const { config, start, finish, count, seed } = await fixture();
  const a = await start(),
    b = await start(),
    code = generateSync({ secret: seed });
  const results = await Promise.allSettled([finish(a, code), finish(b, code)]);
  expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  expect(results.find((r) => r.status === "rejected")?.reason).toMatchObject(denied);
  expect(await count()).toBe(1);
  expect(await loginEvents(config.organizationId)).toHaveLength(1);
});

test("세션·감사 기록 직후 실패하면 step과 챌린지가 복원되고 같은 요청으로 재시도할 수 있다", async () => {
  const { config, start, finish, count, mfa } = await fixture();
  const challenge = await start();
  const insert = auditRepo.insertConsoleAudit;
  vi.spyOn(auditRepo, "insertConsoleAudit").mockImplementationOnce(async (...args) => {
    await insert(...args);
    throw new Error("rollback");
  });
  await expect(finish(challenge)).rejects.toThrow(/^CONSOLE_LOGIN_FAILED$/);
  expect(await count()).toBe(0);
  expect(await loginEvents(config.organizationId)).toEqual([]);
  expect((await mfa())?.lastUsedStep).toBe(1);
  await finish(challenge);
  expect(await count()).toBe(1);
  expect(await loginEvents(config.organizationId)).toHaveLength(1);
});

test("조회 직후 만료된 챌린지는 정상 코드로도 세션과 step을 남기지 않는다", async () => {
  const { start, finish, count, mfa } = await fixture();
  const challenge = await start();
  const lookup = repo.findLoginProof;
  vi.spyOn(repo, "findLoginProof").mockImplementationOnce(async (...args) => {
    const proof = await lookup(...args);
    await db
      .update(tables.verification)
      .set({ expiresAt: new Date(0) })
      .where(eq(tables.verification.id, proof!.id));
    return proof;
  });
  await expect(finish(challenge)).rejects.toMatchObject(denied);
  expect(await count()).toBe(0);
  expect((await mfa())?.lastUsedStep).toBe(1);
});

test("비밀번호 변경 후 기존 챌린지를 사용할 수 없다", async () => {
  const { id, start, finish, count } = await fixture();
  const challenge = await start();
  await db
    .update(passwordCredential)
    .set({ passwordChangedAt: new Date(0).toISOString() })
    .where(eq(passwordCredential.accountId, id));
  await expect(finish(challenge)).rejects.toMatchObject(denied);
  expect(await count()).toBe(0);
});

test("챌린지를 다시 발급해도 실패 횟수와 계정 잠금이 남는다", async () => {
  const { config, id, start, finish, count } = await fixture();
  for (let i = 0; i < 2; i++) {
    const challenge = await start();
    for (let attempt = 0; attempt < 5; attempt++)
      await expect(finish(challenge, "invalid")).rejects.toMatchObject(denied);
  }
  const [factor] = await db
    .select({
      attempts: tables.twoFactor.failedVerificationCount,
      until: tables.twoFactor.lockedUntil,
    })
    .from(tables.twoFactor)
    .where(eq(tables.twoFactor.userId, id));
  expect(factor?.attempts).toBe(10);
  expect(factor?.until?.getTime()).toBeGreaterThan(Date.now());
  expect(await loginEvents(config.organizationId)).toEqual([]);
  await expect(finish(await start())).rejects.toMatchObject(denied);
  expect(await count()).toBe(0);
  expect(await loginEvents(config.organizationId)).toEqual([
    {
      actorId: null,
      channel: "anonymous",
      action: auditAction.authLimited,
      outcome: "limited",
      details: { kind: "mfa" },
    },
  ]);
  vi.spyOn(auditRepo, "insertConsoleAudit").mockRejectedValueOnce(new Error("private input"));
  await expect(finish(await start())).rejects.toMatchObject(denied);
  expect(auditRepo.insertConsoleAudit).toHaveBeenCalledTimes(1);
  expect(await count()).toBe(0);
  expect(await loginEvents(config.organizationId)).toHaveLength(1);
});

test("고정 슈퍼 멤버십은 별도 동적 역할 없이 인증하고 기본 owner는 거부한다", async () => {
  const { id, start, finish, count } = await fixture();
  const own = eq(tables.member.userId, id);
  await db.update(tables.member).set({ role: "owner" }).where(own);
  await expect(start()).rejects.toMatchObject(denied);
  await db.update(tables.member).set({ role: "super_admin" }).where(own);
  await finish(await start());
  expect(await count()).toBe(1);
});

test("정지 후 복귀하거나 멤버십이 사라지면 진행 중이던 로그인은 거부한다", async () => {
  const { id, start, finish, count } = await fixture();
  const challenge = await start();
  const active = { role: "ADMIN", status: "ACTIVE" } as const;
  const suspended = { role: "ADMIN", status: "SUSPENDED" } as const;
  await changeConsoleAccountAccess(id, { ...active, version: 3 }, suspended);
  await changeConsoleAccountAccess(id, { ...suspended, version: 4 }, active);
  await expect(finish(challenge)).rejects.toMatchObject(denied);
  const fresh = await start();
  await db.delete(tables.member).where(eq(tables.member.userId, id));
  await expect(finish(fresh)).rejects.toMatchObject(denied);
  await expect(start()).rejects.toMatchObject(denied);
  expect(await count()).toBe(0);
});
