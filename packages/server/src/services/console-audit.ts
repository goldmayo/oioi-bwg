import "server-only";

import { auditAction } from "../audit/console-actions";
import { consoleEventSchema, type ConsoleEvent } from "../audit/console-event";
import type { Transaction } from "../db";
import {
  findAdminEvidence,
  findExternalRequest,
  hasCompletedWaveformJob,
  insertConsoleAudit,
} from "../repositories/console-audit-repository";

function invalidLink(): never {
  throw new Error("CONSOLE_AUDIT_LINK_INVALID");
}

function adminSource(event: ConsoleEvent) {
  switch (event.action) {
    case auditAction.roleReplaced:
      return "assign";
    case auditAction.roleRevoked:
      return "revoke";
    case auditAction.recoveryDeliveryFailed:
      return "issueRecovery";
    case auditAction.invitationResent:
    case auditAction.mailRequested:
      return "invite";
    default:
      return invalidLink();
  }
}

async function verifyEvidence(tx: Transaction, event: ConsoleEvent) {
  const { actor, action, details, organizationId } = event;
  if (organizationId === null) return;
  if ("adminEventId" in details) {
    const row = await findAdminEvidence(tx, organizationId, details.adminEventId);
    if (row?.action !== adminSource(event)) invalidLink();
    if (actor.channel === "host" && actor.uid !== row.operatorUid) invalidLink();
    if (actor.channel === "console" && actor.accountId !== row.actorId) invalidLink();
  }
  if ("requestId" in details) {
    const row = await findExternalRequest(tx, organizationId, details.requestId);
    const expected =
      action === auditAction.imageStored ? auditAction.imageRequested : auditAction.mailRequested;
    if (row?.action !== expected) invalidLink();
    if ("accountId" in actor && actor.accountId !== row.actorId) invalidLink();
    if (actor.channel === "host" && actor.uid !== row.operatorUid) invalidLink();
  }
  if (
    action === auditAction.waveformRegistered &&
    !(await hasCompletedWaveformJob(tx, details.jobId))
  )
    invalidLink();
}

/** 인가된 서비스가 확인한 사실만 받는다. 변경과 같은 tx에서 호출하고 저장 실패를 삼키지 않는다. */
export async function recordConsoleAudit(tx: Transaction, input: ConsoleEvent): Promise<void> {
  const result = consoleEventSchema.safeParse(input);
  // 잘못 들어온 키·원문이나 Zod 상세를 진단 경계로 넘기지 않는다.
  if (!result.success) throw new Error("CONSOLE_AUDIT_EVENT_INVALID");
  await verifyEvidence(tx, result.data);
  await insertConsoleAudit(tx, result.data);
}
