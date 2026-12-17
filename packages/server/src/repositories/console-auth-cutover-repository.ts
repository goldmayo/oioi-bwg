import "server-only";

import { and, eq, isNull, like, or, sql } from "drizzle-orm";
import type { Transaction } from "../db";
import {
  consoleAdminRegistration as registration,
  consoleAuthSchema as auth,
  operatorSession,
  pushInstallation,
} from "../db/schema";

const { session, verification, twoFactor } = auth;
const activeBinding = eq(pushInstallation.enabled, true);
// Better Auth의 2FA 증명과 서버 증명만 지운다. 초대·최초 등록·복구 승인은 별도 수명을 갖는다.
const loginProof = or(
  like(verification.identifier, "2fa-%"),
  like(verification.identifier, "console-login-%"),
);

export async function cutoverSuper(tx: Transaction, organizationId: string, lock: boolean) {
  const query = tx
    .select({ id: registration.accountId })
    .from(registration)
    .innerJoin(twoFactor, eq(twoFactor.userId, registration.accountId))
    .where(
      and(
        eq(registration.organizationId, organizationId),
        isNull(registration.invitationId),
        or(isNull(twoFactor.lockedUntil), sql`${twoFactor.lockedUntil} <= clock_timestamp()`),
      ),
    );
  const [row] = await (lock ? query.for("share", { of: twoFactor }) : query);
  return row?.id;
}

export async function cutoverTargets(tx: Transaction, lock: boolean) {
  if (lock) {
    // 앱과 발송 워커를 멈춘 뒤에만 실행한다. 경합 중에는 대기하지 않는다.
    await tx.execute(sql`lock table ${session}, ${verification}, ${operatorSession}, ${pushInstallation}
      in share row exclusive mode nowait`);
  }
  // 동일 건수의 교체·갱신도 검출한다. 쿠키·코드·토큰 원문은 조회하지 않는다.
  const snapshot = {
    count: sql<number>`count(*)::int`,
    fingerprint: sql<
      string | null
    >`encode(sha256(convert_to(string_agg(id::text || ':' || xmin::text, ',' order by id), 'UTF8')), 'hex')`,
  };
  const [sessions] = await tx.select(snapshot).from(session);
  const [proofs] = await tx.select(snapshot).from(verification).where(loginProof);
  const [operators] = await tx.select(snapshot).from(operatorSession);
  const [push] = await tx.select(snapshot).from(pushInstallation).where(activeBinding);
  return { sessions: sessions!, proofs: proofs!, operators: operators!, push: push! };
}

export async function revokeCutoverTargets(tx: Transaction) {
  await tx.delete(operatorSession);
  await tx.delete(session);
  await tx.delete(verification).where(loginProof);
  await tx
    .update(pushInstallation)
    .set({
      enabled: false,
      bindingVersion: sql`${pushInstallation.bindingVersion} + 1`,
      updatedAt: sql`now()`,
    })
    .where(activeBinding);
}
