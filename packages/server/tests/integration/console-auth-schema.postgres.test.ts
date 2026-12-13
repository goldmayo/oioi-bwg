import { randomBytes } from "node:crypto";

import argon2 from "argon2";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { symmetricEncrypt } from "better-auth/crypto";
import { organization, twoFactor } from "better-auth/plugins";
import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/organization/access";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { generateSync } from "otplib";
import postgres from "postgres";
import { afterAll, beforeAll, expect, test } from "vitest";

import { generateAdminMfaSecret } from "../../src/auth/admin-mfa-totp";
import { createEntityId } from "../../src/db/entity-id";
import { account, consoleAuthSchema as tables } from "../../src/db/schema";

const url = new URL(process.env.DATABASE_URL ?? "http://invalid");
if (
  !["postgres:", "postgresql:"].includes(url.protocol) ||
  url.search ||
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  !/^\/oioi_m7_test_[a-z0-9_]+$/.test(url.pathname)
)
  throw new Error("Refusing non-isolated database");
const client = postgres(url.toString(), { max: 2 });
const db = drizzle(client);
const statements = { ...defaultStatements, HomeCarousel: ["read"] } as const;
const ac = createAccessControl(statements);
const hashPassword = (value: string) => argon2.hash(value, { type: argon2.argon2id });
const auth = betterAuth({
  baseURL: "http://localhost:3001",
  secret: randomBytes(32).toString("hex"),
  advanced: { database: { generateId: createEntityId } },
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

beforeAll(async () => {
  const key = (await auth.$context).secretConfig;
  await db.insert(account).values({ id, role: "ADMIN", status: "ACTIVE" });
  await db
    .insert(tables.user)
    .values({ id, name: "fixture", email, emailVerified: true, twoFactorEnabled: true });
  await db
    .insert(tables.account)
    .values({
      userId: id,
      accountId: id,
      providerId: "credential",
      password: await hashPassword(password),
    });
  await db
    .insert(tables.twoFactor)
    .values({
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
afterAll(async () => {
  try {
    await db.delete(tables.organization).where(eq(tables.organization.id, organizationId));
    await db.delete(tables.user).where(eq(tables.user.id, id));
    await db.delete(account).where(eq(account.id, id));
  } finally {
    await client.end();
  }
});

function requestHeaders(response: Headers) {
  return new Headers({
    cookie: response
      .getSetCookie()
      .map((item) => item.split(";")[0])
      .join("; "),
  });
}

test("영속 스키마에서 비밀번호·TOTP로 로그인하고 동적 역할로 초대 후 취소한다", async () => {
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
    db
      .insert(tables.account)
      .values({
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
