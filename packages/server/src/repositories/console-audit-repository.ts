import "server-only";

import { and, eq } from "drizzle-orm";

import type { ConsoleEvent } from "../audit/console-event";
import type { Transaction } from "../db";
import { consoleAdminEvent, consoleAuditEvent, waveformJob } from "../db/schema";

export async function findAdminEvidence(tx: Transaction, organizationId: string, id: string) {
  const e = consoleAdminEvent;
  const [row] = await tx
    .select({ action: e.action, actorId: e.actorId, operatorUid: e.operatorUid })
    .from(e)
    .where(and(eq(e.organizationId, organizationId), eq(e.id, id)));
  return row;
}

export async function findExternalRequest(tx: Transaction, organizationId: string, id: string) {
  const e = consoleAuditEvent;
  const [row] = await tx
    .select({ action: e.action, actorId: e.actorId, operatorUid: e.operatorUid })
    .from(e)
    .where(and(eq(e.organizationId, organizationId), eq(e.id, id)));
  return row;
}

export async function hasCompletedWaveformJob(tx: Transaction, id: string) {
  const [row] = await tx
    .select({ id: waveformJob.id })
    .from(waveformJob)
    .where(and(eq(waveformJob.id, id), eq(waveformJob.status, "SUCCEEDED")));
  return !!row;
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
