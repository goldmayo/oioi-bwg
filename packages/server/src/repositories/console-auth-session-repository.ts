import "server-only";

import { and, eq, gt, isNull, sql } from "drizzle-orm";

import type { DbExecutor, Transaction } from "../db";
import {
  account,
  adminMfa,
  consoleAdminRegistration as registration,
  consoleAuthSchema as auth,
} from "../db/schema";

export async function revokeTransferredSessions(
  tx: Transaction,
  id: string,
  reason: "reset" | "access",
) {
  await tx.delete(auth.session).where(eq(auth.session.userId, id));
  if (reason !== "reset") return;
  await tx.delete(auth.twoFactor).where(eq(auth.twoFactor.userId, id));
  await tx
    .delete(auth.account)
    .where(and(eq(auth.account.userId, id), eq(auth.account.providerId, "credential")));
}

export async function findConsoleSessionFacts(
  db: DbExecutor,
  userId: string,
  sessionId: string,
  token?: string,
) {
  const { session, user, twoFactor, member, organizationRole } = auth;
  const [row] = await db
    .select({
      status: account.status,
      role: account.role,
      enabledAt: adminMfa.enabledAt,
      version: adminMfa.version,
      sessionVersion: session.mfaVersion,
      enabled: user.twoFactorEnabled,
      verified: twoFactor.verified,
      emailVerified: user.emailVerified,
      organizationId: session.activeOrganizationId,
      memberRole: member.role,
      firstSuperId: registration.accountId,
      permission: organizationRole.permission,
    })
    .from(session)
    .innerJoin(account, eq(account.id, session.userId))
    .innerJoin(user, eq(user.id, account.id))
    .innerJoin(adminMfa, eq(adminMfa.accountId, account.id))
    .innerJoin(twoFactor, eq(twoFactor.userId, account.id))
    // MFA 증명만 확인하는 호출에서도 조직이 없는 세션을 구분할 수 있게 한다.
    .leftJoin(
      member,
      and(
        eq(member.userId, session.userId),
        eq(member.organizationId, session.activeOrganizationId),
      ),
    )
    .leftJoin(
      registration,
      and(
        eq(registration.organizationId, member.organizationId),
        eq(registration.accountId, member.userId),
        isNull(registration.invitationId),
      ),
    )
    .leftJoin(
      organizationRole,
      and(
        eq(organizationRole.organizationId, member.organizationId),
        eq(organizationRole.role, member.role),
      ),
    )
    .where(
      and(
        eq(session.id, sessionId),
        eq(session.userId, userId),
        token === undefined ? undefined : eq(session.token, token),
        gt(session.expiresAt, sql`clock_timestamp()`),
      ),
    );
  return row;
}
