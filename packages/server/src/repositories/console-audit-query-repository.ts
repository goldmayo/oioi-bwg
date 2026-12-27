import "server-only";
import type { AuditQuery } from "@oioi-bwg/contracts/console-audit";
import { and, desc, eq, inArray, isNull, ne, notInArray, or, sql } from "drizzle-orm";

import {
  accessActions,
  auditAction,
  contentActions,
  operatorActions,
} from "../audit/console-actions";
import type { Transaction } from "../db";
import { consoleAdminEvent as admin, consoleAuditEvent as event } from "../db/schema";
import { auditTimestamp, beforeAuditCursor } from "./console-audit-history-repository";

const content = [...contentActions, auditAction.guidesTransferred];

function matchesScope(scope: AuditQuery["scope"]) {
  switch (scope) {
    case "admin":
      return notInArray(event.action, [...content, ...operatorActions, ...accessActions]);
    case "content":
      return inArray(event.action, content);
    case "operator":
      return inArray(event.action, operatorActions);
    case "access":
      return inArray(event.action, accessActions);
    case "all":
      return undefined;
  }
}

// 조직 없는 계정·인증·연결 이력의 소속을 추측하지 않는다. 공용 콘텐츠와 파형만 예외다.
export function listAuditEvents(
  tx: Transaction,
  organizationId: string,
  query: AuditQuery,
  limit: number,
) {
  const visible = or(
    eq(event.organizationId, organizationId),
    and(
      isNull(event.organizationId),
      inArray(event.action, [...content, auditAction.waveformRegistered]),
    ),
  );
  return tx
    .select({
      at: auditTimestamp(event.createdAt),
      id: event.id,
      organizationId: event.organizationId,
      action: event.action,
      outcome: event.outcome,
      channel: event.channel,
      actorId: event.actorId,
      operatorUid: event.operatorUid,
      details: event.details,
      adminTarget: admin.targetId,
    })
    .from(event)
    .leftJoin(
      admin,
      and(
        eq(admin.organizationId, event.organizationId),
        sql`${admin.id}::text = ${event.details}->>'adminEventId'`,
      ),
    )
    .where(
      and(
        visible,
        matchesScope(query.scope),
        query.reads === "include" ? undefined : ne(event.action, auditAction.auditResponse),
        beforeAuditCursor(event.createdAt, event.id, "audit", query.cursor),
      ),
    )
    .orderBy(desc(event.createdAt), desc(event.id))
    .limit(limit);
}
export type AuditRow = Awaited<ReturnType<typeof listAuditEvents>>[number];
