import "server-only";

import { and, eq, gt, sql } from "drizzle-orm";
import type { DbExecutor, Transaction } from "../db";
import { adminMfa, consoleAuthSchema as auth } from "../db/schema";

const { verification, twoFactor } = auth;

export function discardRecoveryGrant(db: DbExecutor, id: string) {
  return db.delete(verification).where(eq(verification.id, id)).returning({ id: verification.id });
}

// 호출자가 조직과 계정을 잠갔다. 새 승인 한 건만 유효하게 유지한다.
export async function replaceRecoveryGrant(
  tx: Transaction,
  id: string,
  identifier: string,
  value: string,
) {
  await tx.delete(verification).where(eq(verification.identifier, identifier));
  await tx.insert(verification).values({
    id,
    identifier,
    value,
    expiresAt: sql`clock_timestamp() + interval '10 minutes'`,
  });
}

export async function advanceRecoveryGrant(
  tx: Transaction,
  proof: { id: string; value: string },
  value: string,
) {
  const [row] = await tx
    .update(verification)
    .set({ value })
    .where(
      and(
        eq(verification.id, proof.id),
        eq(verification.value, proof.value),
        gt(verification.expiresAt, sql`clock_timestamp()`),
      ),
    )
    .returning({ id: verification.id });
  return row;
}

export async function replaceAdminFactor(
  tx: Transaction,
  facts: { id: string; version: number; factorId: string },
  data: { encryptedSecret: string; secret: string; backupCodes: string; lastUsedStep: number },
) {
  const [mfa] = await tx
    .update(adminMfa)
    .set({
      version: facts.version + 1,
      enabledAt: sql`clock_timestamp()`,
      encryptedSecret: data.encryptedSecret,
      lastUsedStep: data.lastUsedStep,
    })
    .where(and(eq(adminMfa.accountId, facts.id), eq(adminMfa.version, facts.version)))
    .returning({ id: adminMfa.accountId });
  if (!mfa) return;
  const [factor] = await tx
    .update(twoFactor)
    .set({
      secret: data.secret,
      backupCodes: data.backupCodes,
      failedVerificationCount: 0,
      lockedUntil: null,
    })
    .where(and(eq(twoFactor.userId, facts.id), eq(twoFactor.id, facts.factorId)))
    .returning({ id: twoFactor.id });
  return factor;
}
