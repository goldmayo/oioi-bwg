import "server-only";

import { and, eq } from "drizzle-orm";

import type { DbExecutor, Transaction } from "../db";
import {
  account,
  adminMfa,
  consoleAuthSchema as auth,
  consoleAuthTransfer,
  passwordCredential,
} from "../db/schema";

export async function readTransferSource(db: DbExecutor, id: string) {
  const [row] = await db
    .select({ account, credential: passwordCredential, mfa: adminMfa })
    .from(account)
    .innerJoin(passwordCredential, eq(passwordCredential.accountId, account.id))
    .innerJoin(adminMfa, eq(adminMfa.accountId, account.id))
    .where(eq(account.id, id));
  return row;
}

export async function lockTransferRole(tx: Transaction, organizationId: string, roleId: string) {
  const table = auth.organizationRole;
  const [row] = await tx
    .select({ role: table.role })
    .from(table)
    .where(and(eq(table.organizationId, organizationId), eq(table.id, roleId)))
    .for("share");
  return row?.role;
}

export async function readCompletedTransfer(tx: Transaction, id: string) {
  const [record] = await tx
    .select()
    .from(consoleAuthTransfer)
    .where(eq(consoleAuthTransfer.accountId, id));
  if (!record) return null;
  const { user, account: login, member, twoFactor } = auth;
  const [target] = await tx
    .select({ email: user.email, password: login.password, role: member.role })
    .from(user)
    .innerJoin(login, and(eq(login.userId, user.id), eq(login.providerId, "credential")))
    .innerJoin(
      member,
      and(eq(member.userId, user.id), eq(member.organizationId, record.organizationId)),
    )
    .innerJoin(twoFactor, eq(twoFactor.userId, user.id))
    .where(and(eq(user.id, id), user.emailVerified, user.twoFactorEnabled, twoFactor.verified))
    .for("share");
  return { record, target };
}

export async function insertConsoleTransfer(
  tx: Transaction,
  record: typeof consoleAuthTransfer.$inferInsert,
  data: { email: string; passwordHash: string; secret: string; backupCodes: string },
) {
  await insertConsoleIdentity(tx, record, data);
  await tx.insert(consoleAuthTransfer).values(record);
}

export async function insertConsoleIdentity(
  tx: Transaction,
  record: { accountId: string; organizationId: string; role: string },
  data: { email: string; passwordHash: string; secret: string; backupCodes: string },
) {
  const { accountId: userId, organizationId, role } = record;
  await tx.insert(auth.user).values({
    id: userId,
    name: userId,
    email: data.email,
    emailVerified: true,
    twoFactorEnabled: true,
  });
  await tx
    .insert(auth.account)
    .values({ userId, accountId: userId, providerId: "credential", password: data.passwordHash });
  await tx
    .insert(auth.twoFactor)
    .values({ userId, verified: true, secret: data.secret, backupCodes: data.backupCodes });
  await tx.insert(auth.member).values({ userId, organizationId, role });
}
