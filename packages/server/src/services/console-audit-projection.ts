import "server-only";
import type { AuditEntry } from "@oioi-bwg/contracts/console-audit";

import { auditAction as a } from "../audit/console-actions";
import { consoleEventSchema, type ConsoleEvent } from "../audit/console-event";
import type { AuditRow } from "../repositories/console-audit-query-repository";
import type { BusinessRow } from "../repositories/console-audit-history-repository";

type Target = AuditEntry["target"];
type Evidence = AuditEntry["evidence"];

function subject(kind: Target["kind"], id?: string, evidence: Evidence = {}) {
  return { target: id ? { kind, id } : { kind }, evidence };
}

function describe(event: ConsoleEvent, adminTarget: string | null) {
  const { action, details: d } = event;
  if ("adminEventId" in d) {
    if (!adminTarget) throw new Error("CONSOLE_AUDIT_LINK_INVALID");
    return subject(
      action === a.invitationResent || action === a.mailRequested ? "invitation" : "account",
      adminTarget,
      { referenceId: d.adminEventId },
    );
  }
  if ("accountId" in d) return subject("account", d.accountId);
  if ("requestId" in d) return subject("request", d.requestId);
  if ("connectionId" in d)
    return subject("connection", d.connectionId, "reason" in d ? { reason: d.reason } : {});
  if ("songId" in d && "albumId" in d) return subject("song", d.songId, { referenceId: d.albumId });
  if ("albumId" in d) return subject("album", d.albumId);
  if ("carouselId" in d)
    return subject("carousel", d.carouselId, {
      version: d.version,
      count: "changes" in d ? d.changes.length : d.publishedCount,
    });
  if ("assetId" in d) return subject("asset", d.assetId);
  switch (action) {
    case a.emptyGuideDeleted:
      return subject("guide", d.guideId, { referenceId: d.songId });
    case a.guidesTransferred:
      return subject("batch", d.batchId, { referenceId: d.jobId, count: d.count });
    case a.waveformRegistered:
      return subject("job", d.jobId, { replaced: d.replaced });
    case a.sessionsRevoked:
      return subject("sessions", undefined, { count: d.sessions, reason: d.mode });
    case a.adminListResponse:
      return subject("admins", undefined, {
        source: d.source,
        count: d.memberCount,
        invitationCount: d.invitationCount,
      });
    case a.auditResponse:
      return subject("audit", undefined, {
        scope: d.scope,
        count: d.count,
        source: d.source,
        includedReads: d.includedReads,
      });
    case a.loginSucceeded:
      return subject("login", undefined, { method: d.method });
    case a.authLimited:
      return subject(d.kind);
    case a.accessDenied:
      return subject(d.operation === "admin" ? "admins" : d.operation);
    default:
      throw new Error("CONSOLE_AUDIT_ACTION_INVALID");
  }
}

// DB의 상세 JSON은 쓰기 계약으로 재검증하고 표시할 필드만 다시 구성한다.
export function projectAudit(row: AuditRow): AuditEntry {
  const { at, id, organizationId, action, outcome, channel, actorId, operatorUid, details } = row;
  const actor =
    channel === "host"
      ? { channel, uid: operatorUid }
      : actorId
        ? { channel, accountId: actorId }
        : { channel };
  const event = consoleEventSchema.parse({ id, organizationId, action, outcome, actor, details });
  const identity = event.actor;
  const actorDto: AuditEntry["actor"] =
    "accountId" in identity
      ? { kind: identity.channel, accountId: identity.accountId }
      : identity.channel === "host"
        ? { kind: "host", uid: identity.uid }
        : { kind: identity.channel };
  return {
    at,
    id,
    origin: "audit",
    action,
    outcome: event.outcome,
    actor: actorDto,
    ...describe(event, row.adminTarget),
  };
}

function businessActor(row: BusinessRow): AuditEntry["actor"] {
  // 직접 등록도 Job을 종료한다. 수행자는 별도의 등록 기록에서만 확인한다.
  if (row.origin === "job") return { kind: "unknown" };
  if (row.origin === "delivery") return { kind: "worker" };
  if (row.operatorUid !== null) return { kind: "host", uid: row.operatorUid };
  // 이관 지정 계정이나 초대자를 이전 자료의 실제 작성자·수락자로 단정하지 않는다.
  if (row.actorId && row.action !== "accept") return { kind: "account", accountId: row.actorId };
  return { kind: "unknown" };
}

function businessTarget(row: BusinessRow) {
  const { targetId, action, version } = row;
  switch (action) {
    case "invite":
    case "cancel":
      return subject("invitation", targetId);
    case "createRole":
    case "updateRole":
    case "deleteRole":
      return subject("role", targetId);
    case "guide.snapshot":
    case "guide.publish":
    case "guide.unpublish":
      return subject("guide", targetId, { version: version ?? undefined });
    case "waveform.job":
      return subject("song", targetId);
    case "notification.delivery":
      return subject("job", targetId);
    default:
      return subject("account", targetId, {
        referenceId: row.invitationId ?? row.recoveryRequestId ?? undefined,
      });
  }
}

export function projectBusiness(row: BusinessRow) {
  const { id, at, origin, action, status, errorCode } = row;
  const { target, evidence } = businessTarget(row);
  return {
    id,
    at,
    origin,
    action,
    actor: businessActor(row),
    target,
    outcome: status === "FAILED" ? "failed" : status === "ACCEPTED" ? "submitted" : "success",
    evidence: errorCode ? { ...evidence, errorCode } : evidence,
  };
}
