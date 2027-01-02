import "server-only";
import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import type {
  NotificationHistoryInput,
  NotificationListInput,
} from "@oioi-bwg/contracts/notification";
import type { DbExecutor } from "../db";
import {
  notification,
  notificationDelivery,
  pushInstallation,
  song,
  waveformJob,
} from "../db/schema";

// 삭제·개명 전 곡명을 따로 보존하지 않는다. 읽음 RETURNING도 같은 한 문장으로 조회한다.
function notificationFields(db: DbExecutor) {
  const title = db
    .select({ title: sql<string>`coalesce(${song.title}, '')` })
    .from(waveformJob)
    .innerJoin(song, eq(song.id, waveformJob.songId))
    .where(eq(waveformJob.id, notification.resourceId));
  return {
    id: notification.id,
    type: notification.type,
    resourceId: notification.resourceId,
    resourceType: notification.resourceType,
    createdAt: notification.createdAt,
    readAt: notification.readAt,
    songTitle: sql<string | null>`${title}`,
  };
}

export function findNotifications(db: DbExecutor, accountId: string, input: NotificationListInput) {
  return db
    .select(notificationFields(db))
    .from(notification)
    .where(
      and(
        eq(notification.recipientAccountId, accountId),
        input.cursor
          ? sql`(${notification.createdAt}, ${notification.id}) < (select created_at, id from notification where id = ${input.cursor} and recipient_account_id = ${accountId})`
          : undefined,
      ),
    )
    .orderBy(desc(notification.createdAt), desc(notification.id))
    .limit(input.limit + 1);
}
export async function countUnreadNotifications(db: DbExecutor, accountId: string) {
  const [row] = await db
    .select({ count: count() })
    .from(notification)
    .where(and(eq(notification.recipientAccountId, accountId), isNull(notification.readAt)));
  return row?.count ?? 0;
}
function historyFilter(accountId: string, input: NotificationHistoryInput) {
  return and(
    eq(notification.recipientAccountId, accountId),
    input.status === "unread" ? isNull(notification.readAt) : undefined,
    input.type ? eq(notification.type, input.type) : undefined,
  );
}
export function findNotificationHistory(
  db: DbExecutor,
  accountId: string,
  input: NotificationHistoryInput,
) {
  return db
    .select(notificationFields(db))
    .from(notification)
    .where(historyFilter(accountId, input))
    .orderBy(desc(notification.createdAt), desc(notification.id))
    .limit(input.limit)
    .offset(input.offset);
}
export async function countNotificationHistory(
  db: DbExecutor,
  accountId: string,
  input: NotificationHistoryInput,
) {
  const [row] = await db
    .select({ count: count() })
    .from(notification)
    .where(historyFilter(accountId, input));
  return row?.count ?? 0;
}
export async function findNotification(db: DbExecutor, accountId: string, id: string) {
  const [row] = await db
    .select(notificationFields(db))
    .from(notification)
    .where(and(eq(notification.id, id), eq(notification.recipientAccountId, accountId)));
  return row;
}
export function setNotificationRead(db: DbExecutor, accountId: string, id: string) {
  return db
    .update(notification)
    .set({ readAt: sql`coalesce(${notification.readAt}, now())` })
    .where(and(eq(notification.recipientAccountId, accountId), eq(notification.id, id)))
    .returning(notificationFields(db));
}
export function setAllNotificationsRead(db: DbExecutor, accountId: string) {
  return db
    .update(notification)
    .set({ readAt: sql`now()` })
    .where(and(eq(notification.recipientAccountId, accountId), isNull(notification.readAt)));
}
export async function insertNotification(db: DbExecutor, input: typeof notification.$inferInsert) {
  const [row] = await db
    .insert(notification)
    .values(input)
    .onConflictDoNothing({
      target: [notification.recipientAccountId, notification.type, notification.eventKey],
    })
    .returning();
  return row;
}
export async function insertNotificationDeliveries(
  db: DbExecutor,
  row: typeof notification.$inferSelect,
) {
  const installations = await db
    .select({ id: pushInstallation.id, bindingVersion: pushInstallation.bindingVersion })
    .from(pushInstallation)
    .where(
      and(
        eq(pushInstallation.accountId, row.recipientAccountId),
        eq(pushInstallation.enabled, true),
        sql`${pushInstallation.expiresAt} > now()`,
      ),
    );
  if (!installations.length) return [];
  return db
    .insert(notificationDelivery)
    .values(
      installations.map((installation) => ({
        notificationId: row.id,
        installationId: installation.id,
        bindingVersion: installation.bindingVersion,
        expiresAt: new Date(new Date(row.createdAt).getTime() + 86400_000).toISOString(),
      })),
    )
    .onConflictDoNothing()
    .returning({ deliveryId: notificationDelivery.id });
}
