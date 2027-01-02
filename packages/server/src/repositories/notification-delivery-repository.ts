import "server-only";
import { and, eq, exists, gt, isNull, lte, sql } from "drizzle-orm";
import type { DbExecutor } from "../db";
import {
  notification,
  notificationDelivery as delivery,
  pushInstallation as installation,
} from "../db/schema";
import { notificationRecipients } from "./notification-recipient";

function pendingDelivery(id: string) {
  return and(
    eq(delivery.id, id),
    eq(delivery.status, "PENDING"),
    isNull(delivery.leaseToken),
    lte(delivery.nextAttemptAt, sql`now()`),
  );
}

export async function findPendingDelivery(db: DbExecutor, id: string) {
  const [row] = await db
    .select({ id: delivery.id, attemptCount: delivery.attemptCount, expiresAt: delivery.expiresAt })
    .from(delivery)
    .where(pendingDelivery(id));
  return row;
}
function eligibleTarget(db: DbExecutor, id: string, organizationId: string | null) {
  const recipient = notificationRecipients(db, organizationId);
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
    .innerJoin(
      recipient,
      and(eq(recipient.id, installation.accountId), eq(recipient.version, installation.mfaVersion)),
    )
    .where(
      and(
        pendingDelivery(id),
        gt(delivery.expiresAt, sql`now()`),
        gt(installation.expiresAt, sql`now()`),
        eq(installation.enabled, true),
      ),
    );
}

export async function findDeliveryTarget(
  db: DbExecutor,
  id: string,
  organizationId: string | null,
) {
  const [row] = await eligibleTarget(db, id, organizationId);
  return row;
}

// 제출 경계가 커밋되면 이전 버전의 PENDING 전용 실행기도 이 건을 회수할 수 없다.
export async function beginNotificationSubmission(
  db: DbExecutor,
  id: string,
  attemptCount: number,
  organizationId: string | null,
) {
  const rows = await db
    .update(delivery)
    .set({
      status: "OUTCOME_UNKNOWN",
      attemptCount: attemptCount + 1,
      stoppedAt: sql`now()`,
      lastErrorCode: null,
    })
    .where(
      and(
        pendingDelivery(id),
        eq(delivery.attemptCount, attemptCount),
        exists(eligibleTarget(db, id, organizationId)),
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
  attemptCount: number,
  expectedStatus: "PENDING" | "OUTCOME_UNKNOWN",
  update: DeliveryResult,
) {
  const rows = await db
    .update(delivery)
    .set({
      ...update,
      stoppedAt:
        update.status === "DISCARDED" || update.status === "OUTCOME_UNKNOWN" ? sql`now()` : null,
      attemptCount: attemptCount + 1,
    })
    .where(
      and(
        eq(delivery.id, id),
        eq(delivery.attemptCount, expectedStatus === "PENDING" ? attemptCount : attemptCount + 1),
        isNull(delivery.leaseToken),
        eq(delivery.status, expectedStatus),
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
