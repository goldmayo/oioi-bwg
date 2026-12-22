import "server-only";
import { SYSTEM_ROLE } from "@oioi-bwg/contracts/authorization";

import { and, eq, gt, isNotNull, isNull, sql } from "drizzle-orm";

import type { DbExecutor, Transaction } from "../db";
import {
  account,
  adminMfa,
  consoleAuthSchema as auth,
  passwordCredential as credential,
} from "../db/schema";

const {
  user,
  account: login,
  member,
  organizationRole: role,
  twoFactor,
  verification,
  session,
} = auth;

export async function readLoginFacts(
  db: DbExecutor,
  organizationId: string,
  by: { email: string } | { id: string },
  lock = false,
) {
  const query = db
    .select({
      id: user.id,
      email: user.email,
      verifiedAt: credential.emailVerifiedAt,
      loginId: login.id,
      hash: login.password,
      changedAt: credential.passwordChangedAt,
      version: adminMfa.version,
      enabledAt: adminMfa.enabledAt,
      encryptedSecret: adminMfa.encryptedSecret,
      factorId: twoFactor.id,
      factor: twoFactor.secret,
      memberId: member.id,
      organizationId: member.organizationId,
      role: member.role,
    })
    .from(account)
    .innerJoin(credential, eq(credential.accountId, account.id))
    .innerJoin(adminMfa, eq(adminMfa.accountId, account.id))
    .innerJoin(user, eq(user.id, account.id))
    .innerJoin(login, and(eq(login.userId, user.id), eq(login.providerId, "credential")))
    .innerJoin(twoFactor, eq(twoFactor.userId, user.id))
    .innerJoin(member, and(eq(member.userId, user.id), eq(member.organizationId, organizationId)))
    .where(
      and(
        "email" in by ? eq(user.email, by.email) : eq(user.id, by.id),
        eq(account.role, "ADMIN"),
        eq(account.status, "ACTIVE"),
        eq(credential.email, user.email),
        isNotNull(credential.emailVerifiedAt),
        eq(credential.passwordHash, login.password),
        user.emailVerified,
        user.twoFactorEnabled,
        twoFactor.verified,
        isNotNull(adminMfa.enabledAt),
      ),
    );
  const [facts] = await (lock ? query.for("share") : query);
  if (!facts) return;
  // 고정 멤버십은 인증만 허용한다. 슈퍼 권한은 관리 서비스가 최초 등록 기록까지 대조한다.
  if (facts.role === SYSTEM_ROLE.SUPER_ADMIN) return { ...facts, roleId: null };
  const assigned = db
    .select({ id: role.id })
    .from(role)
    .where(and(eq(role.organizationId, organizationId), eq(role.role, facts.role)));
  const [dynamic] = await (lock ? assigned.for("share") : assigned);
  return dynamic ? { ...facts, roleId: dynamic.id } : undefined;
}

export async function saveLoginProof(
  tx: Transaction,
  identifier: string,
  value: string,
  expiresAt: Date,
) {
  return tx.insert(verification).values({ identifier, value, expiresAt });
}

export async function findLoginProof(db: DbExecutor, identifier: string) {
  const rows = await db
    .select({ id: verification.id, value: verification.value })
    .from(verification)
    .where(
      and(
        eq(verification.identifier, identifier),
        gt(verification.expiresAt, sql`clock_timestamp()`),
      ),
    )
    .limit(2);
  return rows.length === 1 ? rows[0] : undefined;
}

export function consumeLoginProof(tx: Transaction, proof: { id: string; value: string }) {
  return tx
    .delete(verification)
    .where(
      and(
        eq(verification.id, proof.id),
        eq(verification.value, proof.value),
        gt(verification.expiresAt, sql`clock_timestamp()`),
      ),
    )
    .returning({ id: verification.id });
}

export async function bindConsoleSession(
  tx: Transaction,
  token: string,
  userId: string,
  mfaVersion: number,
  activeOrganizationId: string,
) {
  return tx
    .update(session)
    .set({ mfaVersion, activeOrganizationId })
    .where(and(eq(session.token, token), eq(session.userId, userId), isNull(session.mfaVersion)))
    .returning({ id: session.id });
}
