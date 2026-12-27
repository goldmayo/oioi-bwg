import "server-only";
import { and, eq, exists, gt, isNotNull, sql } from "drizzle-orm";
import type { DbExecutor } from "../db";
import {
  account,
  adminMfa,
  notification,
  notificationDelivery as delivery,
  pushInstallation as installation,
} from "../db/schema";

export async function claimNotificationDelivery(db: DbExecutor, leaseToken: string) {
  const [row] = await db
    .update(delivery)
    .set({
      leaseToken,
      leaseUntil: sql`now() + interval '2 minutes'`,
      attemptCount: sql`${delivery.attemptCount} + 1`,
    })
    .where(
      sql`${delivery.id} = (select id from notification_delivery where status = 'PENDING' and next_attempt_at <= now() and (lease_until is null or lease_until <= now()) order by next_attempt_at, id for update skip locked limit 1)`,
    )
    .returning();
  return row;
}
function eligibleTarget(db: DbExecutor, id: string, leaseToken: string) {
  return db
    .select({
      fid: installation.fid,
      notificationId: notification.id,
      installationId: installation.id,
      bindingVersion: installation.bindingVersion,
      expiresAt: delivery.expiresAt,
    })
    .from(delivery)
    .innerJoin(notification, eq(notification.id, delivery.notificationId))
    .innerJoin(
      installation,
      and(
        eq(installation.id, delivery.installationId),
        eq(installation.bindingVersion, delivery.bindingVersion),
        eq(installation.accountId, notification.recipientAccountId),
      ),
    )
    .innerJoin(account, eq(account.id, installation.accountId))
    .innerJoin(
      adminMfa,
      and(eq(adminMfa.accountId, account.id), eq(adminMfa.version, installation.mfaVersion)),
    )
    .where(
      and(
        eq(delivery.id, id),
        eq(delivery.leaseToken, leaseToken),
        gt(delivery.leaseUntil, sql`now()`),
        eq(delivery.status, "PENDING"),
        gt(delivery.expiresAt, sql`now()`),
        gt(installation.expiresAt, sql`now()`),
        eq(installation.enabled, true),
        eq(account.status, "ACTIVE"),
        eq(account.role, "ADMIN"),
        isNotNull(adminMfa.enabledAt),
      ),
    );
}

export async function findDeliveryTarget(db: DbExecutor, id: string, leaseToken: string) {
  const [row] = await eligibleTarget(db, id, leaseToken);
  return row;
}

// 제출 경계가 커밋되면 이전 버전의 PENDING 전용 실행기도 이 건을 회수할 수 없다.
export async function beginNotificationSubmission(db: DbExecutor, id: string, leaseToken: string) {
  const rows = await db
    .update(delivery)
    .set({ status: "OUTCOME_UNKNOWN", stoppedAt: sql`now()`, lastErrorCode: null })
    .where(
      and(
        eq(delivery.id, id),
        eq(delivery.leaseToken, leaseToken),
        eq(delivery.status, "PENDING"),
        exists(eligibleTarget(db, id, leaseToken)),
      ),
    )
    .returning({ id: delivery.id });
  return rows.length === 1;
}

export type DeliveryResult =
  | { status: "ACCEPTED"; acceptedAt: string; lastErrorCode: null }
  | { status: "DISCARDED"; lastErrorCode: string }
  | { status: "PENDING"; nextAttemptAt: string; lastErrorCode: string }
  | { status: "OUTCOME_UNKNOWN"; lastErrorCode: null };

export async function finishNotificationDelivery(
  db: DbExecutor,
  id: string,
  leaseToken: string,
  expectedStatus: "PENDING" | "OUTCOME_UNKNOWN",
  update: DeliveryResult,
) {
  const rows = await db
    .update(delivery)
    .set({
      ...update,
      stoppedAt:
        update.status === "DISCARDED" || update.status === "OUTCOME_UNKNOWN" ? sql`now()` : null,
      leaseToken: null,
      leaseUntil: null,
    })
    .where(
      and(
        eq(delivery.id, id),
        eq(delivery.leaseToken, leaseToken),
        eq(delivery.status, expectedStatus),
        expectedStatus === "PENDING" ? gt(delivery.leaseUntil, sql`now()`) : undefined,
      ),
    )
    .returning({ id: delivery.id });
  return rows.length === 1;
}
export function discardPushRegistration(db: DbExecutor, id: string, bindingVersion: number) {
  return db
    .update(installation)
    .set({ enabled: false, bindingVersion: sql`${installation.bindingVersion} + 1` })
    .where(and(eq(installation.id, id), eq(installation.bindingVersion, bindingVersion)));
}
