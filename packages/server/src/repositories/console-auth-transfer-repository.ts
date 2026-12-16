import "server-only";

import { and, eq, inArray, or } from "drizzle-orm";

import type { DbExecutor, Transaction } from "../db";
import {
  account,
  adminMfa,
  consoleAdminEvent,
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

// 서로 상대방을 이전하는 두 작업도 Account 잠금 순서는 같다.
export function lockTransferAccounts(tx: Transaction, operatorId: string, accountId: string) {
  return tx
    .select({ id: account.id })
    .from(account)
    .where(inArray(account.id, [operatorId, accountId]))
    .orderBy(account.id)
    .for("update");
}

export async function readTransferRole(
  tx: Transaction,
  organizationId: string,
  roleId: string,
  lock: boolean,
) {
  const table = auth.organizationRole;
  const query = tx
    .select({ role: table.role, permission: table.permission })
    .from(table)
    .where(and(eq(table.organizationId, organizationId), eq(table.id, roleId)));
  const [row] = await (lock ? query.for("share") : query);
  return row;
}

export async function transferUserExists(tx: Transaction, id: string, email: string) {
  const [row] = await tx
    .select({ id: auth.user.id })
    .from(auth.user)
    .where(or(eq(auth.user.id, id), eq(auth.user.email, email)))
    .limit(1);
  return !!row;
}

export async function readTransferEvent(tx: Transaction, requestId: string) {
  const [event] = await tx
    .select()
    .from(consoleAdminEvent)
    .where(eq(consoleAdminEvent.id, requestId));
  return event;
}

export async function readCompletedTransfer(tx: Transaction, id: string, lock: boolean) {
  const [record] = await tx
    .select()
    .from(consoleAuthTransfer)
    .where(eq(consoleAuthTransfer.accountId, id));
  if (!record) return null;
  const { user, account: login, member, twoFactor } = auth;
  const query = tx
    .select({
      email: user.email,
      password: login.password,
      role: member.role,
      secret: twoFactor.secret,
    })
    .from(user)
    .innerJoin(login, and(eq(login.userId, user.id), eq(login.providerId, "credential")))
    .innerJoin(
      member,
      and(eq(member.userId, user.id), eq(member.organizationId, record.organizationId)),
    )
    .innerJoin(twoFactor, eq(twoFactor.userId, user.id))
    .where(and(eq(user.id, id), user.emailVerified, user.twoFactorEnabled, twoFactor.verified));
  const [target] = await (lock ? query.for("share") : query);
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
