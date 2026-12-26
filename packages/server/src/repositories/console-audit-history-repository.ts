import "server-only";

import type { AuditQuery } from "@oioi-bwg/contracts/console-audit";
import { and, eq, isNotNull, sql, type SQL, type SQLWrapper } from "drizzle-orm";

import { auditAction } from "../audit/console-actions";
import type { Transaction } from "../db";
import {
  cheerGuidePublication as publication,
  cheerGuideSnapshot as snapshot,
  consoleAdminEvent as admin,
  consoleAdminRegistration as registration,
  consoleAuditEvent as audit,
  notification,
  notificationDelivery as delivery,
  waveformJob as job,
} from "../db/schema";

type Cursor = NonNullable<AuditQuery["cursor"]>;
export type BusinessRow = {
  at: string;
  id: string;
  origin: Exclude<Cursor["origin"], "audit">;
  action: string;
  actorId: string | null;
  operatorUid: number | null;
  targetId: string;
  version: number | null;
  status: string | null;
  errorCode: string | null;
  recoveryRequestId: string | null;
  invitationId: string | null;
};

// Date 변환에서 유실되는 마이크로초를 커서 비교까지 유지한다.
export function auditTimestamp(time: SQLWrapper) {
  return sql<string>`to_char(${time} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
}

export function beforeAuditCursor(
  time: SQLWrapper,
  id: SQLWrapper,
  origin: Cursor["origin"],
  cursor: AuditQuery["cursor"],
) {
  if (!cursor) return undefined;
  // 시간과 ID가 같으면 원장 이름의 ASCII 내림차순으로 다음 행을 구분한다.
  const comparison = origin < cursor.origin ? sql`<=` : sql`<`;
  return sql`(${time}, ${id}) ${comparison} (${cursor.at}::timestamptz, ${cursor.id}::uuid)`;
}

// 같은 조직·수행자·업무의 보완 이력이 있는 경우만 보완 행으로 대체한다.
function originalAdminEvents(organizationId: string) {
  return and(
    eq(admin.organizationId, organizationId),
    sql`not exists (
      select 1 from ${audit}
      where ${audit.organizationId} = ${admin.organizationId}
        and ${audit.actorId} = ${admin.actorId}
        and ${audit.details} ? 'adminEventId'
        and ${audit.details}->>'adminEventId' = ${admin.id}::text
        and ${audit.action} = case ${admin.action}
          when 'invite' then ${auditAction.invitationResent}
          when 'assign' then ${auditAction.roleReplaced}
          when 'revoke' then ${auditAction.roleRevoked}
        end
    )`,
  );
}

/** 관리자 원장은 조직 소속이다. 응원법·파형·전달 기록은 조직 구분이 없는 공용 콘텐츠 근거다. */
export async function listBusinessHistory(
  tx: Transaction,
  organizationId: string,
  query: AuditQuery,
  limit: number,
): Promise<BusinessRow[]> {
  const sources: SQL[] = [];
  function include(
    origin: BusinessRow["origin"],
    table: SQLWrapper,
    time: SQLWrapper,
    id: SQLWrapper,
    fields: {
      action: SQLWrapper;
      targetId: SQLWrapper;
      where?: SQL;
    } & Partial<
      Record<Exclude<keyof BusinessRow, "origin" | "at" | "id" | "action" | "targetId">, SQLWrapper>
    >,
  ) {
    const where = and(fields.where, beforeAuditCursor(time, id, origin, query.cursor));
    sources.push(sql`(
      select ${time} as occurred_at, ${id} as id, ${origin}::text as origin,
        ${fields.action} as action, ${fields.targetId} as "targetId",
        ${fields.actorId ?? sql`null::uuid`} as "actorId",
        ${fields.operatorUid ?? sql`null::integer`} as "operatorUid",
        ${fields.version ?? sql`null::integer`} as version,
        ${fields.status ?? sql`null::text`} as status,
        ${fields.errorCode ?? sql`null::text`} as "errorCode",
        ${fields.recoveryRequestId ?? sql`null::uuid`} as "recoveryRequestId",
        ${fields.invitationId ?? sql`null::uuid`} as "invitationId"
      from ${table}
      ${where ? sql`where ${where}` : sql.empty()}
      order by ${time} desc, ${id} desc limit ${limit}
    )`);
  }

  if (query.scope === "all" || query.scope === "admin") {
    include("admin", admin, admin.createdAt, admin.id, {
      action: admin.action,
      targetId: admin.targetId,
      actorId: admin.actorId,
      operatorUid: admin.operatorUid,
      recoveryRequestId: admin.recoveryRequestId,
      invitationId: sql`case when ${admin.action} = 'accept' then (
        select ${registration.invitationId} from ${registration}
        where ${registration.organizationId} = ${admin.organizationId}
          and ${registration.accountId} = ${admin.targetId}
      ) end`,
      where: originalAdminEvents(organizationId),
    });
  }
  if (query.scope === "all" || query.scope === "content") {
    include("snapshot", snapshot, snapshot.createdAt, snapshot.id, {
      action: sql`'guide.snapshot'::text`,
      targetId: snapshot.cheerGuideId,
      actorId: snapshot.createdByAccountId,
      version: snapshot.versionNo,
    });
    include("publication", publication, publication.createdAt, publication.id, {
      action: sql`case ${publication.action} when 'PUBLISH' then 'guide.publish' when 'UNPUBLISH' then 'guide.unpublish' end`,
      targetId: publication.cheerGuideId,
      actorId: publication.actorAccountId,
      version: publication.publicationNo,
    });
  }
  if (query.scope === "all" || query.scope === "operator") {
    include("job", job, job.finishedAt, job.id, {
      action: sql`'waveform.job'::text`,
      targetId: job.songId,
      status: job.status,
      errorCode: job.errorCode,
      where: and(isNotNull(job.finishedAt), sql`${job.status} in ('SUCCEEDED','FAILED')`),
    });
    // 제공자 접수만 시각이 있다. 곡과 Job이 지워져도 기존 알림의 리소스 ID는 남는다.
    const deliveries = sql`${delivery} join ${notification} on ${notification.id} = ${delivery.notificationId}`;
    include("delivery", deliveries, delivery.acceptedAt, delivery.id, {
      action: sql`'notification.delivery'::text`,
      targetId: notification.resourceId,
      status: delivery.status,
      where: and(eq(delivery.status, "ACCEPTED"), isNotNull(delivery.acceptedAt)),
    });
  }
  if (!sources.length) return [];
  return tx.execute<BusinessRow>(sql`
    select ${auditTimestamp(sql`occurred_at`)} as "at", id, origin, action, "targetId", "actorId",
      "operatorUid", version, status, "errorCode", "recoveryRequestId", "invitationId"
    from (${sql.join(sources, sql` union all `)}) as history
    order by occurred_at desc, id desc, origin collate "C" desc limit ${limit}
  `);
}
