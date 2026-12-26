import { randomBytes } from "node:crypto";

import argon2 from "argon2";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { symmetricEncrypt } from "better-auth/crypto";
import { organization, twoFactor } from "better-auth/plugins";
import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/organization/access";
import { eq, sql } from "drizzle-orm";
import { generateSync } from "otplib";
import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";

import { generateAdminMfaSecret } from "../../src/auth/admin-mfa-totp";
import { createEntityId } from "../../src/db/entity-id";
import {
  account,
  adminMfa,
  consoleAuditEvent,
  consoleAuthSchema as tables,
} from "../../src/db/schema";
import { getDatabase } from "../../src/db";
import { encryptAdminMfaSecret } from "../../src/auth/admin-mfa-crypto";
import * as audit from "../../src/repositories/console-audit-repository";
import * as sessions from "../../src/repositories/console-auth-session-repository";
import { managementOverview } from "../../src/repositories/console-role-repository";
import { createConsoleRequestAuthorization } from "../../src/services/console-request-authorization";
import {
  getAdminHomeCarousel,
  publishAdminHomeCarousel,
  saveAdminHomeCarouselDraft,
} from "../../src/services/home-carousel-service";
import {
  hasCurrentConsoleMfa,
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
const statements = { ...defaultStatements, HomeCarousel: ["read"] } as const;
const ac = createAccessControl(statements);
const hashPassword = (value: string) => argon2.hash(value, { type: argon2.argon2id });
const config = {
  baseURL: "http://localhost:3001",
  secret: randomBytes(32).toString("hex"),
};
const auth = betterAuth({
  ...config,
  advanced: { cookiePrefix: "oioi-console", database: { generateId: createEntityId } },
  database: drizzleAdapter(db, { provider: "pg", schema: tables }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    password: {
      hash: hashPassword,
      verify: ({ hash, password }) => argon2.verify(hash, password),
    },
  },
  plugins: [
    twoFactor(),
    organization({
      ac,
      roles: { owner: ac.newRole(statements) },
      dynamicAccessControl: { enabled: true },
      allowUserToCreateOrganization: false,
    }),
  ],
});
const id = createEntityId();
const organizationId = createEntityId();
const email = `${id}@example.invalid`;
const password = randomBytes(16).toString("hex");
const secret = generateAdminMfaSecret();
const member = { userId: id, organizationId, role: "owner" };

beforeEach(async () => {
  const key = (await auth.$context).secretConfig;
  await db.insert(account).values({ id, role: "ADMIN", status: "ACTIVE" });
  await db.insert(adminMfa).values({
    accountId: id,
    version: 3,
    lastUsedStep: 1,
    enabledAt: new Date().toISOString(),
    encryptedSecret: encryptAdminMfaSecret(id, secret, randomBytes(32)),
  });
  await db
    .insert(tables.user)
    .values({ id, name: "fixture", email, emailVerified: true, twoFactorEnabled: true });
  await db.insert(tables.account).values({
    userId: id,
    accountId: id,
    providerId: "credential",
    password: await hashPassword(password),
  });
  await db.insert(tables.twoFactor).values({
    userId: id,
    verified: true,
    secret: await symmetricEncrypt({ key, data: `base32:${secret}` }),
    backupCodes: await symmetricEncrypt({ key, data: "[]" }),
  });
  await db
    .insert(tables.organization)
    .values({ id: organizationId, name: "테스트", slug: organizationId });
  await db.insert(tables.member).values(member);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await db.delete(tables.organization).where(eq(tables.organization.id, organizationId));
  await db.delete(tables.user).where(eq(tables.user.id, id));
  await db.delete(adminMfa).where(eq(adminMfa.accountId, id));
  await db.delete(account).where(eq(account.id, id));
});
afterAll(() => db.$client.end());

test("관리자와 대기 초대는 SQL 조회 단계에서 동일한 규칙으로 주소를 가린다", async () => {
  await db.transaction(async (tx) => {
    const invitationId = createEntityId();
    await tx.insert(tables.invitation).values({
      id: invitationId,
      organizationId,
      inviterId: id,
      email,
      role: "editor",
      expiresAt: new Date(Date.now() + 60_000),
    });
    for (const [raw, masked] of [
      ["admin+test@example.invalid", "ad***@e***"],
      ["a@example.invalid", "***@e***"],
      ["ab@example.invalid", "***@e***"],
      ["a@b", "***"],
      ["not-an-address", "***"],
      ["admin@@example.invalid", "***"],
      ["ad***@example.invalid", "***"],
      ["ad***@e***", "***"],
    ] as const) {
      await tx.update(tables.user).set({ email: raw }).where(eq(tables.user.id, id));
      await tx
        .update(tables.invitation)
        .set({ email: raw })
        .where(eq(tables.invitation.id, invitationId));
      const result = await managementOverview(tx, organizationId);
      expect(result.members).toMatchObject([{ userId: id, email: masked }]);
      expect(result.invitations).toMatchObject([{ id: invitationId, email: masked }]);
    }
  });
});

function requestHeaders(response: Headers) {
  return new Headers({
    cookie: response
      .getSetCookie()
      .map((item) => item.split(";")[0])
      .join("; "),
  });
}

async function loginWithTotp() {
  const challenge = await auth.api.signInEmail({ body: { email, password }, returnHeaders: true });
  expect("twoFactorRedirect" in challenge.response && challenge.response.twoFactorRedirect).toBe(
    true,
  );
  const login = await auth.api.verifyTOTP({
    headers: requestHeaders(challenge.headers),
    body: { code: generateSync({ secret }) },
    returnHeaders: true,
  });
  const headers = requestHeaders(login.headers);
  return headers;
}

const authorize = createConsoleRequestAuthorization({ ...config, organizationId });
const denied = { code: "UNAUTHENTICATED" };
const forbidden = { code: "FORBIDDEN" };

async function delegatedSession() {
  const cookie = (await loginWithTotp()).get("cookie")!;
  const role = "editor";
  await db.insert(tables.organizationRole).values({
    organizationId,
    role,
    permission: '{"HomeCarousel":["read","update"]}',
  });
  await db.update(tables.member).set({ role }).where(eq(tables.member.userId, id));
  await db
    .update(tables.session)
    .set({ mfaVersion: 3, activeOrganizationId: organizationId })
    .where(eq(tables.session.userId, id));
  return cookie;
}

test("같은 세션의 다음 요청부터 위임 권한을 다시 읽고 공개 변경과 잘못된 권한 묶음을 거절한다", async () => {
  const cookie = await delegatedSession();
  const { context, mfaVersion } = await authorize(cookie);
  expect(context.user.id).toBe(id);
  expect(context.organizationId).toBe(organizationId);
  expect(mfaVersion).toBe(3);
  expect(context.ability.can("manage", "all")).toBe(false);
  expect(context.ability.can("update", "HomeCarousel")).toBe(true);
  await expect(getAdminHomeCarousel(context)).resolves.toBeDefined();
  const input = { expectedLockVersion: 0, items: [] };
  await expect(publishAdminHomeCarousel(context, input)).rejects.toMatchObject(forbidden);
  const setActions = (...actions: string[]) =>
    db
      .update(tables.organizationRole)
      .set({ permission: JSON.stringify({ HomeCarousel: actions }) })
      .where(eq(tables.organizationRole.organizationId, organizationId));
  await setActions("read", "upload");
  const next = await authorize(cookie);
  expect(next.context.ability.can("upload", "HomeCarousel")).toBe(true);
  await expect(saveAdminHomeCarouselDraft(next.context, input)).rejects.toMatchObject(forbidden);
  await setActions("read", "publish");
  await expect(authorize(cookie)).rejects.toMatchObject(forbidden);
});

test("서버가 정한 조직과 멤버십이 일치해야 하며 기본 owner로 승격하지 않는다", async () => {
  const cookie = await delegatedSession();
  const other = createConsoleRequestAuthorization({ ...config, organizationId: createEntityId() });
  await expect(other(cookie)).rejects.toMatchObject(forbidden);
  for (const role of ["owner", "super_admin"]) {
    await db.update(tables.member).set({ role }).where(eq(tables.member.userId, id));
    await expect(authorize(cookie)).rejects.toMatchObject(forbidden);
  }
  await db.delete(tables.member).where(eq(tables.member.userId, id));
  await expect(authorize(cookie)).rejects.toMatchObject(forbidden);
});

test("서명 검증 직후 세션이 회수되면 같은 요청의 권한 조회도 실패한다", async () => {
  const cookie = await delegatedSession();
  const read = sessions.findConsoleSessionFacts;
  vi.spyOn(sessions, "findConsoleSessionFacts").mockImplementationOnce(async (...args) => {
    await db.delete(tables.session).where(eq(tables.session.userId, id));
    return read(...args);
  });
  await expect(authorize(cookie)).rejects.toMatchObject(denied);
  await expect(authorize(cookie)).rejects.toMatchObject(denied);
});

test("서명·만료·MFA 버전과 계정 상태를 매번 대조한다", async () => {
  const cookie = await delegatedSession();
  await expect(authorize(null)).rejects.toMatchObject(denied);
  const wrongKey = createConsoleRequestAuthorization({
    ...config,
    organizationId,
    secret: randomBytes(32).toString("hex"),
  });
  await expect(wrongKey(cookie)).rejects.toMatchObject(denied);
  const own = eq(tables.session.userId, id);
  await db.update(tables.session).set({ mfaVersion: null }).where(own);
  await expect(authorize(cookie)).rejects.toMatchObject(denied);
  await db.update(tables.session).set({ mfaVersion: 2 }).where(own);
  await expect(authorize(cookie)).rejects.toMatchObject(denied);
  await db.update(tables.session).set({ mfaVersion: 3 }).where(own);
  await db.update(account).set({ status: "SUSPENDED" }).where(eq(account.id, id));
  await expect(authorize(cookie)).rejects.toMatchObject(denied);
  await db.update(account).set({ status: "ACTIVE" }).where(eq(account.id, id));
  await authorize(cookie);
  await db
    .update(tables.session)
    .set({ expiresAt: new Date(0) })
    .where(own);
  await expect(authorize(cookie)).rejects.toMatchObject(denied);
});

test("영속 스키마에서 비밀번호·TOTP로 로그인하고 동적 역할로 초대 후 취소한다", async () => {
  const headers = await loginWithTotp();
  expect((await auth.api.getSession({ headers }))?.user.id).toBe(id);
  const role = "carousel-reader";
  const permission = { HomeCarousel: ["read"] };
  await auth.api.createOrgRole({ headers, body: { organizationId, role, permission } });
  const saved = await auth.api.getOrgRole({ headers, query: { organizationId, roleName: role } });
  expect(saved.permission).toEqual(permission);
  const invite = await auth.api.createInvitation({
    headers,
    body: { organizationId, email: "test@example.invalid", role },
  });
  await auth.api.cancelInvitation({ headers, body: { invitationId: invite.id } });
  expect(
    await db
      .select({ status: tables.invitation.status })
      .from(tables.invitation)
      .where(eq(tables.invitation.id, invite.id)),
  ).toEqual([{ status: "canceled" }]);
});

test("기존 계정 연결, 자격증명 소유자와 조직 내 중복·예약 역할을 DB에서 검사한다", async () => {
  await expect(
    db
      .insert(tables.user)
      .values({ id: createEntityId(), name: "missing", email: "missing@example.invalid" }),
  ).rejects.toMatchObject({ cause: { code: "23503" } });
  await expect(
    db.insert(tables.account).values({
      userId: id,
      providerId: "credential",
      accountId: createEntityId(),
      password: "invalid",
    }),
  ).rejects.toMatchObject({ cause: { constraint_name: "console_auth_credential_owner_check" } });
  await expect(db.insert(tables.member).values(member)).rejects.toMatchObject({
    cause: { code: "23505" },
  });
  const role = { organizationId, role: "test-editor", permission: "{}" };
  await db.insert(tables.organizationRole).values(role);
  await expect(db.insert(tables.organizationRole).values(role)).rejects.toMatchObject({
    cause: { code: "23505" },
  });
  await expect(
    db.insert(tables.organizationRole).values({ organizationId, role: "owner", permission: "{}" }),
  ).rejects.toMatchObject({ cause: { constraint_name: "console_auth_role_name_check" } });
  await expect(
    db
      .insert(tables.session)
      .values({ userId: id, token: createEntityId(), expiresAt: new Date(), mfaVersion: 0 }),
  ).rejects.toMatchObject({ cause: { constraint_name: "console_auth_session_mfa_version_check" } });
});

test("MFA 초기화로 실제 로그인 쿠키를 무효화하고 복제한 인증 수단을 제거한다", async () => {
  const headers = await loginWithTotp();
  const session = await auth.api.getSession({ headers });
  const sessionId = session!.session.id;
  expect(await hasCurrentConsoleMfa(id, sessionId)).toBe(false);
  // 회수 검증용으로 버전을 고정한다. 로그인 전환과 step 소모는 별도 검증 대상이다.
  await db.update(tables.session).set({ mfaVersion: 3 }).where(eq(tables.session.id, sessionId));
  expect(await hasCurrentConsoleMfa(id, sessionId)).toBe(true);
  await resetConsoleMfa(id, 3);
  expect(await auth.api.getSession({ headers })).toBeNull();
  expect(await db.$count(tables.twoFactor, eq(tables.twoFactor.userId, id))).toBe(0);
  expect(await db.$count(tables.account, eq(tables.account.userId, id))).toBe(0);
});

test("정지·복귀해도 기존 세션과 뒤늦게 기록된 옛 버전은 사용할 수 없다", async () => {
  const session = () => ({
    id: createEntityId(),
    userId: id,
    token: createEntityId(),
    expiresAt: new Date(Date.now() + 60000),
    mfaVersion: 3,
  });
  await db.insert(tables.session).values([session(), session()]);
  const active = { role: "ADMIN", status: "ACTIVE" } as const;
  const suspended = { role: "ADMIN", status: "SUSPENDED" } as const;
  await changeConsoleAccountAccess(id, { ...active, version: 3 }, suspended);
  expect(await db.$count(tables.session, eq(tables.session.userId, id))).toBe(0);
  await changeConsoleAccountAccess(id, { ...suspended, version: 4 }, active);
  const late = session();
  await db.insert(tables.session).values(late);
  expect(await hasCurrentConsoleMfa(id, late.id)).toBe(false);
  const current = await db.query.adminMfa.findFirst({ where: eq(adminMfa.accountId, id) });
  expect(current).toMatchObject({ version: 5, lastUsedStep: 1 });
});

test("세션 삭제 뒤 실패하면 MFA 초기화와 기존 세션 삭제를 함께 롤백한다", async () => {
  const sessionId = createEntityId();
  await db.insert(tables.session).values({
    id: sessionId,
    userId: id,
    token: createEntityId(),
    expiresAt: new Date(Date.now() + 60000),
    mfaVersion: 3,
  });
  const revoke = sessions.revokeTransferredSessions;
  vi.spyOn(sessions, "revokeTransferredSessions").mockImplementationOnce(async (...args) => {
    await revoke(...args);
    throw new Error("rollback");
  });
  await expect(resetConsoleMfa(id, 3)).rejects.toThrow("rollback");
  expect(await hasCurrentConsoleMfa(id, sessionId)).toBe(true);
  expect(await db.$count(tables.account, eq(tables.account.userId, id))).toBe(1);
});

test.each(["reset", "access"] as const)(
  "호스트 %s 감사 저장이 실패하면 계정·인증 수단·세션과 앞선 감사까지 롤백한다",
  async (operation) => {
    const sessionId = createEntityId();
    await db.insert(tables.session).values({
      id: sessionId,
      userId: id,
      token: createEntityId(),
      expiresAt: new Date(Date.now() + 60000),
      mfaVersion: 3,
    });
    const count = () =>
      db.$count(consoleAuditEvent, sql`${consoleAuditEvent.details}->>'accountId' = ${id}`);
    const before = await count();
    const insert = audit.insertConsoleAudit;
    const write = vi.spyOn(audit, "insertConsoleAudit");
    if (operation === "access") write.mockImplementationOnce(insert);
    write.mockRejectedValueOnce(new Error("audit failure"));
    const action =
      operation === "reset"
        ? resetConsoleMfa(id, 3)
        : changeConsoleAccountAccess(
            id,
            { role: "ADMIN", status: "ACTIVE", version: 3 },
            { role: "USER", status: "SUSPENDED" },
          );
    await expect(action).rejects.toThrow("audit failure");
    expect(await count()).toBe(before);
    expect(await hasCurrentConsoleMfa(id, sessionId)).toBe(true);
    expect(await db.$count(tables.account, eq(tables.account.userId, id))).toBe(1);
  },
);
