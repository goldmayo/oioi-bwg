import "server-only";

import { and, eq, gt, isNotNull, or, sql } from "drizzle-orm";
import type { DbExecutor, Transaction } from "../db";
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
    .select({ id: session.id, createdAt: session.createdAt })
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

// 표시 가능한 주소만 일부 노출한다. 별표를 포함하거나 형식이 불분명한 값은 전부 가린다.
function maskedEmail(email: typeof auth.user.email | typeof invitation.email) {
  return sql<string>`case
    when length(${email}) <= 254
      and ${email} collate "C" ~* '^[a-z0-9]+([._+-][a-z0-9]+)*@[a-z0-9]+([.-][a-z0-9]+)*[.][a-z]{2,}$'
    then
      case when ${email} collate "C" ~* '^[a-z0-9]{2}[^@]' then left(${email}, 2) else '' end
      || '***@' || left(split_part(${email}, '@', 2), 1) || '***'
    else '***'
  end`;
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
  const { user } = auth;
  const members = await tx
    .select({ userId: user.id, email: maskedEmail(user.email), role: member.role })
    .from(user)
    .leftJoin(member, and(eq(member.userId, user.id), eq(member.organizationId, organizationId)))
    .leftJoin(
      consoleAdminRegistration,
      and(
        eq(consoleAdminRegistration.accountId, user.id),
        eq(consoleAdminRegistration.organizationId, organizationId),
      ),
    )
    .leftJoin(
      consoleAuthTransfer,
      and(
        eq(consoleAuthTransfer.accountId, user.id),
        eq(consoleAuthTransfer.organizationId, organizationId),
      ),
    )
    .where(
      or(
        isNotNull(member.id),
        isNotNull(consoleAdminRegistration.accountId),
        isNotNull(consoleAuthTransfer.accountId),
      ),
    )
    .orderBy(user.id);
  const invitations = await tx
    .select({
      id: invitation.id,
      email: maskedEmail(invitation.email),
      role: invitation.role,
      expiresAt: invitation.expiresAt,
    })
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

export async function deleteConsoleSession(
  tx: DbExecutor,
  identity: { id: string; token: string; userId: string },
) {
  await tx
    .delete(session)
    .where(
      and(
        eq(session.id, identity.id),
        eq(session.token, identity.token),
        eq(session.userId, identity.userId),
      ),
    );
}
