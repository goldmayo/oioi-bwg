import "server-only";

import { and, eq, isNull, sql } from "drizzle-orm";
import { auditAction } from "../audit/console-actions";

import type { ConsoleEvent } from "../audit/console-event";
import type { Transaction } from "../db";
import {
  cheerGuidePublication,
  consoleAdminEvent,
  consoleAuditEvent,
  waveformJob,
} from "../db/schema";

export async function findAdminEvidence(tx: Transaction, organizationId: string, id: string) {
  const e = consoleAdminEvent;
  const [row] = await tx
    .select({ action: e.action, actorId: e.actorId, operatorUid: e.operatorUid })
    .from(e)
    .where(and(eq(e.organizationId, organizationId), eq(e.id, id)));
  return row;
}

export async function findExternalRequest(
  tx: Transaction,
  organizationId: string | null,
  id: string,
) {
  const e = consoleAuditEvent;
  const scope =
    organizationId === null ? isNull(e.organizationId) : eq(e.organizationId, organizationId);
  const [row] = await tx
    .select({ action: e.action, actorId: e.actorId, operatorUid: e.operatorUid })
    .from(e)
    .where(and(scope, eq(e.id, id)));
  return row;
}

export async function hasInitialGuidePublication(tx: Transaction, id: string) {
  const p = cheerGuidePublication;
  const [row] = await tx
    .select({ id: p.id })
    .from(p)
    .where(and(eq(p.id, id), eq(p.publicationNo, 1), eq(p.action, "PUBLISH")));
  return !!row;
}

export async function hasCompletedWaveformJob(tx: Transaction, id: string) {
  const [row] = await tx
    .select({ id: waveformJob.id })
    .from(waveformJob)
    .where(and(eq(waveformJob.id, id), eq(waveformJob.status, "SUCCEEDED")));
  return !!row;
}

/** 결과 커밋의 응답만 유실된 경우를 새 저장 요청과 구분한다. */
export async function findImageStorageOutcome(tx: Transaction, requestId: string) {
  const e = consoleAuditEvent;
  const [row] = await tx
    .select({ outcome: e.outcome })
    .from(e)
    .where(
      and(eq(e.action, auditAction.imageStored), sql`${e.details} ->> 'requestId' = ${requestId}`),
    );
  return row?.outcome;
}

export async function insertConsoleAudit(tx: Transaction, event: ConsoleEvent) {
  const { id, organizationId, actor, action, outcome, details } = event;
  await tx.insert(consoleAuditEvent).values({
    id,
    organizationId,
    action,
    outcome,
    details,
    channel: actor.channel,
    actorId: "accountId" in actor ? actor.accountId : null,
    operatorUid: actor.channel === "host" ? actor.uid : null,
  });
}
