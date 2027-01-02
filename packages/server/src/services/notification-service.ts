import { consolePolicy } from "@oioi-bwg/authorization";
import "server-only";
import type {
  Notification,
  NotificationHistoryInput,
  NotificationListInput,
  NotificationType,
} from "@oioi-bwg/contracts/notification";
import { requireUser, type RequestContext } from "../auth/request-context";
import { getDatabase, type Transaction } from "../db";
import { AppError } from "../errors/app-error";
import { enqueuePushDeliveries } from "../jobs/push";
import {
  countUnreadNotifications,
  countNotificationHistory,
  findNotificationHistory,
  findNotification,
  findNotifications,
  insertNotification,
  insertNotificationDeliveries,
  setNotificationRead,
  setAllNotificationsRead,
} from "../repositories/notification-repository";

type Row = NonNullable<Awaited<ReturnType<typeof findNotification>>>;
function owner(ctx: RequestContext) {
  requireUser(ctx);
  if (!consolePolicy.canManage(ctx.ability)) throw new AppError("FORBIDDEN");
  return ctx.user.id;
}
function project(row: Row): Notification {
  const target = row.songTitle === null ? "작업 정보 없음" : row.songTitle.trim() || "제목 없는 곡";
  const outcome = row.type === "WAVEFORM_SUCCEEDED" ? "파형 생성 완료" : "파형 생성 실패";
  return {
    id: row.id,
    type: row.type,
    resourceType: row.resourceType,
    resourceId: row.resourceId,
    createdAt: new Date(row.createdAt).toISOString(),
    readAt: row.readAt ? new Date(row.readAt).toISOString() : null,
    title: `${target} · ${outcome}`,
    href: `/admin/waveform-jobs/${row.resourceId}`,
  };
}
export async function listNotifications(ctx: RequestContext, input: NotificationListInput) {
  const accountId = owner(ctx);
  const [rows, unreadCount] = await Promise.all([
    findNotifications(getDatabase(), accountId, input),
    countUnreadNotifications(getDatabase(), accountId),
  ]);
  const items = rows.slice(0, input.limit);
  return {
    items: items.map(project),
    nextCursor: rows.length > input.limit ? items.at(-1)!.id : null,
    unreadCount,
  };
}
export async function getNotification(ctx: RequestContext, id: string) {
  const row = await findNotification(getDatabase(), owner(ctx), id);
  if (!row) throw new AppError("NOTIFICATION_NOT_FOUND");
  return project(row);
}
export async function listNotificationHistory(
  ctx: RequestContext,
  input: NotificationHistoryInput,
) {
  const accountId = owner(ctx);
  const db = getDatabase();
  const [rows, totalCount, unreadCount] = await Promise.all([
    findNotificationHistory(db, accountId, input),
    countNotificationHistory(db, accountId, input),
    countUnreadNotifications(db, accountId),
  ]);
  return { items: rows.map(project), totalCount, unreadCount };
}
export async function readNotification(ctx: RequestContext, id: string) {
  const [row] = await setNotificationRead(getDatabase(), owner(ctx), id);
  if (!row) throw new AppError("NOTIFICATION_NOT_FOUND");
  return project(row);
}
export async function readAllNotifications(ctx: RequestContext) {
  await setAllNotificationsRead(getDatabase(), owner(ctx));
}
/** 호출자의 결과 transaction에서 저장하며 commit 이후 발송은 앱 adapter가 담당한다. */
export async function recordWaveformNotification(
  tx: Transaction,
  input: { accountId: string; jobId: string; type: NotificationType },
) {
  const row = await insertNotification(tx, {
    recipientAccountId: input.accountId,
    type: input.type,
    resourceType: "WAVEFORM_JOB",
    resourceId: input.jobId,
    eventKey: input.jobId,
  });
  if (!row) return;
  const deliveries = await insertNotificationDeliveries(tx, row);
  await enqueuePushDeliveries(tx, deliveries);
}
