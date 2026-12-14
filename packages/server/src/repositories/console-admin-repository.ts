import "server-only";

import { and, eq, gt, isNull, sql } from "drizzle-orm";
import type { DbExecutor, Transaction } from "../db";
import {
  account,
  adminMfa,
  consoleAdminEvent,
  consoleAdminRegistration as registration,
  consoleAuthSchema as auth,
  passwordCredential,
} from "../db/schema";
import { insertConsoleIdentity } from "./console-auth-transfer-repository";

export async function lockOrganization(tx: Transaction, id: string, create = false) {
  if (create)
    await tx
      .insert(auth.organization)
      .values({ id, name: "Console", slug: id })
      .onConflictDoNothing();
  const [org] = await tx
    .select({ id: auth.organization.id })
    .from(auth.organization)
    .where(eq(auth.organization.id, id))
    .for("update");
  return org;
}

export async function hasSuper(db: DbExecutor, organizationId: string) {
  return (
    (await db.$count(
      registration,
      and(eq(registration.organizationId, organizationId), isNull(registration.invitationId)),
    )) > 0 ||
    (await db.$count(
      auth.member,
      and(eq(auth.member.organizationId, organizationId), eq(auth.member.role, "super_admin")),
    )) > 0
  );
}

export async function readSuper(tx: Transaction, organizationId: string, id: string) {
  const { member, user, twoFactor } = auth;
  const [actor] = await tx
    .select({ version: adminMfa.version })
    .from(registration)
    .innerJoin(
      member,
      and(
        eq(member.userId, registration.accountId),
        eq(member.organizationId, registration.organizationId),
      ),
    )
    .innerJoin(account, eq(account.id, member.userId))
    .innerJoin(adminMfa, eq(adminMfa.accountId, account.id))
    .innerJoin(user, eq(user.id, account.id))
    .innerJoin(twoFactor, eq(twoFactor.userId, user.id))
    .where(
      and(
        eq(member.organizationId, organizationId),
        eq(member.userId, id),
        eq(member.role, "super_admin"),
        isNull(registration.invitationId),
        eq(account.status, "ACTIVE"),
        eq(account.role, "ADMIN"),
        sql`${adminMfa.enabledAt} is not null`,
        user.emailVerified,
        user.twoFactorEnabled,
        twoFactor.verified,
      ),
    )
    .for("share", { of: [member, account, adminMfa, user, twoFactor] });
  return actor;
}

export type Grant = {
  organizationId: string;
  actorId: string;
  version: number;
  email: string;
  role: string;
  invitationId: string | null;
};

export async function emailTaken(tx: Transaction, email: string) {
  return (
    (await tx.$count(passwordCredential, eq(passwordCredential.email, email))) > 0 ||
    (await tx.$count(auth.user, eq(auth.user.email, email))) > 0
  );
}

export async function findAdminRole(tx: Transaction, organizationId: string, role: string) {
  const table = auth.organizationRole;
  const [row] = await tx
    .select()
    .from(table)
    .where(and(eq(table.organizationId, organizationId), eq(table.role, role)))
    .for("share");
  return row;
}

export async function saveGrant(tx: Transaction, grant: Grant, expiresAt: Date) {
  const table = auth.verification;
  const identifier = grant.invitationId
    ? "admin-invite-" + grant.invitationId
    : "admin-bootstrap-" + grant.organizationId;
  await tx.delete(table).where(eq(table.identifier, identifier));
  const [proof] = await tx
    .insert(table)
    .values({ identifier, expiresAt, value: JSON.stringify(grant) })
    .returning({ id: table.id });
  return proof!.id;
}

export async function loadGrant(db: DbExecutor, id: string) {
  const table = auth.verification;
  const [proof] = await db
    .select()
    .from(table)
    .where(and(eq(table.id, id), gt(table.expiresAt, sql`clock_timestamp()`)));
  return proof;
}

export async function consumeGrant(tx: Transaction, id: string, value: string) {
  const table = auth.verification;
  const [proof] = await tx
    .delete(table)
    .where(
      and(eq(table.id, id), eq(table.value, value), gt(table.expiresAt, sql`clock_timestamp()`)),
    )
    .returning({ id: table.id });
  return proof;
}

export async function acceptInvitation(tx: Transaction, grant: Grant) {
  const t = auth.invitation;
  const [row] = await tx
    .update(t)
    .set({ status: "accepted" })
    .where(
      and(
        eq(t.id, grant.invitationId!),
        eq(t.organizationId, grant.organizationId),
        eq(t.email, grant.email),
        eq(t.inviterId, grant.actorId),
        eq(t.role, grant.role),
        eq(t.status, "pending"),
        gt(t.expiresAt, sql`clock_timestamp()`),
      ),
    )
    .returning({ id: t.id });
  return row;
}

export async function recordAdminEvent(
  tx: Transaction,
  event: typeof consoleAdminEvent.$inferInsert,
) {
  await tx.insert(consoleAdminEvent).values(event);
}

export async function registerAdmin(
  tx: Transaction,
  grant: Grant,
  accountId: string,
  data: {
    passwordHash: string;
    secret: string;
    backupCodes: string;
    encryptedSecret: string;
    lastUsedStep: number;
  },
) {
  const { organizationId, invitationId, email, role } = grant;
  const now = new Date().toISOString();
  await tx.insert(registration).values({ accountId, organizationId, invitationId });
  await tx.insert(account).values({ id: accountId, role: "ADMIN", status: "ACTIVE" });
  await tx.insert(passwordCredential).values({
    accountId,
    email,
    passwordHash: data.passwordHash,
    emailVerifiedAt: now,
    passwordChangedAt: now,
  });
  await tx.insert(adminMfa).values({
    accountId,
    version: 1,
    enabledAt: now,
    encryptedSecret: data.encryptedSecret,
    lastUsedStep: data.lastUsedStep,
  });
  await insertConsoleIdentity(tx, { accountId, organizationId, role }, { ...data, email });
}
