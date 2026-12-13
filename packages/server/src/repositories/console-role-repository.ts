import "server-only";

import { and, eq, gt, sql } from "drizzle-orm";
import type { Transaction } from "../db";
import {
  consoleAuthSchema as auth,
  consoleAdminRegistration,
  consoleAuthTransfer,
} from "../db/schema";

const { member, invitation, organizationRole, session } = auth;

export async function currentSession(
  tx: Transaction,
  organizationId: string,
  identity: { id: string; userId: string; token: string },
  version: number,
) {
  const [row] = await tx
    .select({ id: session.id })
    .from(session)
    .where(
      and(
        eq(session.id, identity.id),
        eq(session.userId, identity.userId),
        eq(session.token, identity.token),
        eq(session.activeOrganizationId, organizationId),
        eq(session.mfaVersion, version),
        gt(session.expiresAt, sql`clock_timestamp()`),
      ),
    )
    .for("share");
  return row;
}

export async function roleInUse(tx: Transaction, organizationId: string, role: string) {
  return (
    (await tx.$count(
      member,
      and(eq(member.organizationId, organizationId), eq(member.role, role)),
    )) > 0 ||
    (await tx.$count(
      invitation,
      and(
        eq(invitation.organizationId, organizationId),
        eq(invitation.role, role),
        eq(invitation.status, "pending"),
        gt(invitation.expiresAt, sql`clock_timestamp()`),
      ),
    )) > 0
  );
}

export async function pendingInvite(tx: Transaction, organizationId: string, id: string) {
  const [row] = await tx
    .select()
    .from(invitation)
    .where(
      and(
        eq(invitation.organizationId, organizationId),
        eq(invitation.id, id),
        eq(invitation.status, "pending"),
      ),
    )
    .for("update");
  return row;
}

export async function dropGrant(tx: Transaction, id: string) {
  await tx.delete(auth.verification).where(eq(auth.verification.identifier, "admin-invite-" + id));
}

export async function memberForUpdate(tx: Transaction, organizationId: string, userId: string) {
  const [row] = await tx
    .select()
    .from(member)
    .where(and(eq(member.organizationId, organizationId), eq(member.userId, userId)))
    .for("update");
  return row;
}

export async function restoreMember(
  tx: Transaction,
  organizationId: string,
  userId: string,
  role: string,
) {
  const registration = consoleAdminRegistration;
  const transfer = consoleAuthTransfer;
  const registered = await tx.$count(
    registration,
    and(
      eq(registration.accountId, userId),
      eq(registration.organizationId, organizationId),
      sql`${registration.invitationId} is not null`,
    ),
  );
  const transferred = await tx.$count(
    transfer,
    and(eq(transfer.accountId, userId), eq(transfer.organizationId, organizationId)),
  );
  if (!registered && !transferred) return false;
  await tx.insert(member).values({ userId, organizationId, role });
  return true;
}

export async function managementOverview(tx: Transaction, organizationId: string) {
  const roles = await tx
    .select({
      id: organizationRole.id,
      role: organizationRole.role,
      permission: organizationRole.permission,
    })
    .from(organizationRole)
    .where(eq(organizationRole.organizationId, organizationId));
  const members = await tx
    .select({ userId: member.userId, role: member.role })
    .from(member)
    .where(eq(member.organizationId, organizationId));
  const invitations = await tx
    .select({ id: invitation.id, role: invitation.role, expiresAt: invitation.expiresAt })
    .from(invitation)
    .where(
      and(
        eq(invitation.organizationId, organizationId),
        eq(invitation.status, "pending"),
        gt(invitation.expiresAt, sql`clock_timestamp()`),
      ),
    );
  return { roles, members, invitations };
}
