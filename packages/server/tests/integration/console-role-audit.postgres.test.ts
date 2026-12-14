import { randomBytes } from "node:crypto";

import { betterAuth } from "better-auth";
import { testUtils } from "better-auth/plugins";
import { and, eq } from "drizzle-orm";
import { boolean, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import { buildDelegatedConsoleAbility } from "../../src/auth/console-ability";
import { consoleOrganizationOptions } from "../../src/auth/console-organization";
import type { DbExecutor, Transaction } from "../../src/db";
import { createEntityId } from "../../src/db/entity-id";
import * as schema from "../../src/db/schema";

const url = new URL(process.env.DATABASE_URL ?? "http://invalid");
if (
  !["postgres:", "postgresql:"].includes(url.protocol) ||
  !["127.0.0.1", "localhost"].includes(url.hostname) ||
  !/^\/oioi_m7_test_[a-z0-9_]+$/.test(url.pathname) ||
  url.search
)
  throw new Error("Refusing non-isolated role audit database");

// 세션 전용 임시 테이블로 기존 account 및 실제 인증 설정과 분리한다.
const client = postgres(url.toString(), { max: 1, connection: { statement_timeout: 5000 } });
const db = drizzle(client, { schema });
const tables = {
  account: pgTable("p12_account", {
    id: text().primaryKey(),
    accountId: text(),
    providerId: text(),
    userId: text(),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: timestamp(),
    refreshTokenExpiresAt: timestamp(),
    scope: text(),
    password: text(),
    createdAt: timestamp(),
    updatedAt: timestamp(),
  }),
  verification: pgTable("p12_verification", {
    id: text().primaryKey(),
    identifier: text(),
    value: text(),
    expiresAt: timestamp(),
    createdAt: timestamp(),
    updatedAt: timestamp(),
  }),
  organization: pgTable("p12_organization", {
    id: text().primaryKey(),
    name: text(),
    slug: text(),
    logo: text(),
    metadata: text(),
    createdAt: timestamp(),
  }),
  invitation: pgTable("p12_invitation", {
    id: text().primaryKey(),
    organizationId: text(),
    email: text(),
    role: text(),
    status: text(),
    expiresAt: timestamp(),
    inviterId: text(),
    createdAt: timestamp(),
  }),
  user: pgTable("p12_user", {
    id: text().primaryKey(),
    name: text(),
    email: text(),
    emailVerified: boolean(),
    image: text(),
    createdAt: timestamp(),
    updatedAt: timestamp(),
  }),
  session: pgTable("p12_session", {
    id: text().primaryKey(),
    token: text(),
    userId: text(),
    expiresAt: timestamp(),
    createdAt: timestamp(),
    updatedAt: timestamp(),
    ipAddress: text(),
    userAgent: text(),
    activeOrganizationId: text(),
  }),
  member: pgTable("p12_member", {
    id: text().primaryKey(),
    organizationId: text(),
    userId: text(),
    role: text(),
    createdAt: timestamp(),
  }),
  organizationRole: pgTable("p12_role", {
    id: text().primaryKey(),
    organizationId: text(),
    role: text(),
    permission: text().notNull(),
    createdAt: timestamp(),
    updatedAt: timestamp(),
  }),
};
const audit = pgTable("p12_audit", {
  actor: uuid().notNull(),
  target: uuid().notNull(),
  action: text().notNull(),
  reason: text().notNull(),
  previous: jsonb().notNull(),
  current: jsonb("current_value").notNull(),
});
const secret = randomBytes(32).toString("hex");
const organizationId = createEntityId();
const role = "carousel-editor";
const full = { HomeCarousel: ["read", "update"] };
const limited = { HomeCarousel: ["read"] };

function authFor(executor: DbExecutor) {
  const options = consoleOrganizationOptions(executor, tables);
  return betterAuth({
    ...options,
    baseURL: "http://localhost:3001",
    secret,
    plugins: [...options.plugins, testUtils()],
  });
}

const auth = authFor(db);
let owner: Headers;
let editor: Headers;
let ownerId: string;
beforeAll(async () => {
  await client`create temporary table p12_account (id text primary key, "accountId" text, "providerId" text,
    "userId" text, "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" timestamp,
    "refreshTokenExpiresAt" timestamp, scope text, password text, "createdAt" timestamp, "updatedAt" timestamp)`;
  await client`create temporary table p12_verification (id text primary key, identifier text, value text,
    "expiresAt" timestamp, "createdAt" timestamp, "updatedAt" timestamp)`;
  await client`create temporary table p12_invitation (id text primary key, "organizationId" text, email text,
    role text, status text, "expiresAt" timestamp, "inviterId" text, "createdAt" timestamp)`;
  await client`create temporary table p12_organization (id text primary key, name text, slug text,
    logo text, metadata text, "createdAt" timestamp)`;
  await client`insert into p12_organization (id, name, slug, "createdAt") values (${organizationId}, 'Console', 'console', now())`;
  await client`create temporary table p12_user (id text primary key, name text, email text, "emailVerified" boolean,
    image text, "createdAt" timestamp, "updatedAt" timestamp)`;
  await client`create temporary table p12_session (id text primary key, token text unique, "userId" text,
    "expiresAt" timestamp, "createdAt" timestamp, "updatedAt" timestamp, "ipAddress" text,
    "userAgent" text, "activeOrganizationId" text)`;
  await client`create temporary table p12_member (id text primary key, "organizationId" text,
    "userId" text, role text, "createdAt" timestamp)`;
  await client`create temporary table p12_role (id text primary key, "organizationId" text, role text,
    permission text not null, "createdAt" timestamp, "updatedAt" timestamp, unique ("organizationId", role))`;
  await client`create temporary table p12_audit (actor uuid not null, target uuid not null,
    action text not null, reason text not null constraint reason_required check (length(reason) > 0),
    previous jsonb not null, current_value jsonb not null, created_at timestamptz default now())`;
  const helpers = (await auth.$context).test;
  if (!helpers.addMember) throw new Error("Missing Organization test helper");
  const admin = await helpers.saveUser(helpers.createUser());
  const member = await helpers.saveUser(helpers.createUser());
  ownerId = admin.id;
  await helpers.addMember({ userId: admin.id, organizationId, role: "owner" });
  owner = await helpers.getAuthHeaders({ userId: admin.id });
  await auth.api.createOrgRole({
    headers: owner,
    body: { organizationId, role, permission: full },
  });
  await helpers.addMember({ userId: member.id, organizationId, role });
  editor = await helpers.getAuthHeaders({ userId: member.id });
});
beforeEach(async () => {
  await client`delete from p12_audit`;
  await auth.api.updateOrgRole({
    headers: owner,
    body: { organizationId, roleName: role, data: { permission: full } },
  });
});
afterAll(() => client.end());

async function changePermission(tx: Transaction, headers: Headers, reason: string) {
  const { api } = authFor(tx);
  const session = await api.getSession({ headers });
  if (!session) throw new Error("Missing Better Auth session");
  const [previous] = await tx
    .select()
    .from(tables.organizationRole)
    .where(
      and(
        eq(tables.organizationRole.organizationId, organizationId),
        eq(tables.organizationRole.role, role),
      ),
    )
    .for("update");
  if (!previous) throw new Error("Missing organization role");
  await api.updateOrgRole({
    headers,
    body: { organizationId, roleId: previous.id, data: { permission: limited } },
  });
  const current = await api.getOrgRole({ headers, query: { organizationId, roleName: role } });
  const before: unknown = JSON.parse(previous.permission);
  expect(before).toEqual(full);
  expect(current.permission).toEqual(limited);
  await tx.insert(audit).values({
    actor: session.user.id,
    target: previous.id,
    action: "role.update",
    reason,
    previous: before,
    current: current.permission,
  });
}

async function checkEditor(allowed: boolean) {
  const { success } = await auth.api.hasPermission({
    headers: editor,
    body: { organizationId, permissions: { HomeCarousel: ["update"] } },
  });
  const current = await auth.api.getOrgRole({
    headers: owner,
    query: { organizationId, roleName: role },
  });
  const ability = buildDelegatedConsoleAbility(current.permission);
  expect(success).toBe(allowed);
  expect(ability.can("update", "HomeCarousel")).toBe(allowed);
  expect(ability.can("read", "HomeCarousel")).toBe(true);
}

test("편집자의 역할 변경 요청은 두 테이블에 아무 변경도 남기지 않는다", async () => {
  await expect(
    db.transaction((tx) => changePermission(tx, editor, "직접 변경")),
  ).rejects.toMatchObject({
    status: "FORBIDDEN",
  });
  await checkEditor(true);
  expect(await db.select().from(audit)).toHaveLength(0);
});

test("감사 INSERT 제약 위반은 앞선 Better Auth 권한 변경을 되돌린다", async () => {
  await expect(db.transaction((tx) => changePermission(tx, owner, ""))).rejects.toMatchObject({
    cause: { code: "23514", constraint_name: "reason_required" },
  });
  await checkEditor(true);
  expect(await db.select().from(audit)).toHaveLength(0);
});

test("감사 기록 후 예외가 발생하면 두 쓰기 모두 롤백한다", async () => {
  await expect(
    db.transaction(async (tx) => {
      await changePermission(tx, owner, "권한 회수");
      expect(await tx.select().from(audit)).toHaveLength(1);
      throw new Error("abort after audit");
    }),
  ).rejects.toThrow("abort after audit");
  await checkEditor(true);
  expect(await db.select().from(audit)).toHaveLength(0);
});

test("역할 변경과 감사 이력을 함께 커밋하고 기존 세션에 즉시 반영한다", async () => {
  await checkEditor(true);
  await db.transaction((tx) => changePermission(tx, owner, "권한 회수"));
  await checkEditor(false);
  const target = await auth.api.getOrgRole({
    headers: owner,
    query: { organizationId, roleName: role },
  });
  expect(await db.select().from(audit)).toEqual([
    {
      actor: ownerId,
      target: target.id,
      action: "role.update",
      reason: "권한 회수",
      previous: full,
      current: limited,
    },
  ]);
});
