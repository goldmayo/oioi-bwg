import "server-only";

import { auditAction } from "../audit/console-actions";
import { consoleEventSchema, type ConsoleEvent } from "../audit/console-event";
import type { AuthenticatedRequestContext } from "../auth/request-context";
import { AppError } from "../errors/app-error";
import type { Transaction } from "../db";
import { createEntityId } from "../db/entity-id";
import { lockActiveOperatorConnections } from "../repositories/operator-session-repository";
import {
  findAdminEvidence,
  findExternalRequest,
  hasCompletedWaveformJob,
  hasInitialGuidePublication,
  insertConsoleAudit,
} from "../repositories/console-audit-repository";

function invalidLink(): never {
  throw new Error("CONSOLE_AUDIT_LINK_INVALID");
}

/** 조직이 없는 Auth.js 요청과 Console 인증을 거치지 않은 요청을 구별한다. */
export function consoleAuditScope(ctx: AuthenticatedRequestContext) {
  if (ctx.channel === "operator" || ctx.organizationId === undefined)
    throw new AppError("FORBIDDEN");
  return {
    organizationId: ctx.organizationId,
    actor: { channel: "console", accountId: ctx.user.id },
  } as const;
}

/** Console과 Operator 양쪽에서 진입하는 업무는 서버가 인증한 경로를 사용한다. */
export function authenticatedAuditScope(ctx: AuthenticatedRequestContext) {
  if (ctx.channel !== "operator") return consoleAuditScope(ctx);
  if (ctx.organizationId === undefined) throw new AppError("FORBIDDEN");
  return {
    organizationId: ctx.organizationId,
    actor: { channel: ctx.channel, accountId: ctx.user.id },
  } as const;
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
  if ("adminEventId" in details) {
    if (organizationId === null) invalidLink();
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
    action === auditAction.guidesTransferred &&
    !(await hasInitialGuidePublication(tx, details.jobId))
  )
    invalidLink();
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

type Revocation = Extract<ConsoleEvent, { action: typeof auditAction.operatorRevoked }>;

/** 호출 서비스가 같은 tx에서 연결을 제거하거나 MFA 버전을 바꾼다. 인증 비밀은 조회하지 않는다. */
export async function recordOperatorRevocations(
  tx: Transaction,
  target: Parameters<typeof lockActiveOperatorConnections>[1],
  actor: Revocation["actor"],
  reason: Revocation["details"]["reason"],
) {
  const connections = await lockActiveOperatorConnections(tx, target);
  for (const { connectionId, organizationId, approvedBy } of connections) {
    await recordConsoleAudit(tx, {
      id: createEntityId(),
      organizationId,
      actor,
      action: auditAction.operatorRevoked,
      outcome: "success",
      details: { connectionId, approvedBy, reason },
    });
  }
}
