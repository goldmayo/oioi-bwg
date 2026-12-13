import "server-only";

import { and, eq, gt, sql } from "drizzle-orm";

import type { DbExecutor, Transaction } from "../db";
import { account, adminMfa, consoleAuthSchema as auth } from "../db/schema";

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

export async function findConsoleSessionFacts(db: DbExecutor, userId: string, sessionId: string) {
  const { session, user, twoFactor } = auth;
  const [row] = await db
    .select({
      status: account.status,
      role: account.role,
      enabledAt: adminMfa.enabledAt,
      version: adminMfa.version,
      sessionVersion: session.mfaVersion,
      enabled: user.twoFactorEnabled,
      verified: twoFactor.verified,
    })
    .from(session)
    .innerJoin(account, eq(account.id, session.userId))
    .innerJoin(user, eq(user.id, account.id))
    .innerJoin(adminMfa, eq(adminMfa.accountId, account.id))
    .innerJoin(twoFactor, eq(twoFactor.userId, account.id))
    .where(
      and(eq(session.id, sessionId), eq(session.userId, userId), gt(session.expiresAt, sql`now()`)),
    );
  return row;
}
