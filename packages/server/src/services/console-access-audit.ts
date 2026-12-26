import "server-only";

import { consolePolicy } from "@oioi-bwg/authorization";

import { auditAction } from "../audit/console-actions";
import type { ConsoleEvent } from "../audit/console-event";
import { requireUser, type RequestContext } from "../auth/request-context";
import { getDatabase, type Transaction } from "../db";
import { createEntityId } from "../db/entity-id";
import { AppError } from "../errors/app-error";
import { consoleAuditScope, recordConsoleAudit, authenticatedAuditScope } from "./console-audit";

type Denial = Extract<ConsoleEvent, { action: typeof auditAction.accessDenied }>;
type Limit = Extract<ConsoleEvent, { action: typeof auditAction.authLimited }>;
type AuditResponse = Extract<ConsoleEvent, { action: typeof auditAction.auditResponse }>;

/** 업무 트랜잭션을 종료한 뒤 호출한다. 감사 장애가 원래 거절을 바꾸지 않는다. */
async function recordRejection(event: Denial | Limit) {
  try {
    await getDatabase().transaction((tx) => recordConsoleAudit(tx, event));
  } catch {
    console.warn("CONSOLE_AUDIT_WRITE_FAILED", event.action);
  }
}

export function recordAuthLimit(organizationId: string | null, kind: Limit["details"]["kind"]) {
  return recordRejection({
    id: createEntityId(),
    organizationId,
    actor: { channel: "anonymous" },
    action: auditAction.authLimited,
    outcome: "limited",
    details: { kind },
  });
}

export function recordAccessDenial(
  scope: Pick<Denial, "organizationId" | "actor">,
  operation: Denial["details"]["operation"],
) {
  return recordRejection({
    id: createEntityId(),
    organizationId: scope.organizationId,
    actor: scope.actor,
    action: auditAction.accessDenied,
    outcome: "denied",
    details: { operation, code: "FORBIDDEN" },
  });
}

/** 민감 업무를 시도한 Console 또는 Operator 인증 문맥만 사용한다. */
export async function recordSensitiveDenial(
  error: unknown,
  ctx: RequestContext | undefined,
  operation: Denial["details"]["operation"],
) {
  if (!(error instanceof AppError) || error.code !== "FORBIDDEN") return;
  if (!ctx?.user || ctx.organizationId === undefined) return;
  await recordAccessDenial(authenticatedAuditScope(ctx), operation);
}

/** 화면 진입과 데이터 조회에서 같은 조직 및 슈퍼관리자 조건을 확인한다. */
export async function requireAuditAccess(ctx: RequestContext) {
  requireUser(ctx);
  const { organizationId } = ctx;
  if (!organizationId || ctx.channel === "operator" || !consolePolicy.canManage(ctx.ability)) {
    const error = new AppError("FORBIDDEN");
    await recordSensitiveDenial(error, ctx, "audit");
    throw error;
  }
  return { organizationId, actor: consoleAuditScope(ctx).actor };
}

/** 검증한 감사 목록 DTO만 반환한다. 저장 실패 시 목록을 전달하지 않는다. */
export async function readAuditedPage<Page extends { items: readonly unknown[] }>(
  ctx: RequestContext,
  query: Omit<AuditResponse["details"], "count">,
  read: (tx: Transaction, organizationId: string) => Promise<Page>,
): Promise<Page> {
  const { actor, organizationId } = await requireAuditAccess(ctx);
  return getDatabase().transaction(async (tx) => {
    const page = await read(tx, organizationId);
    await recordConsoleAudit(tx, {
      id: createEntityId(),
      actor,
      organizationId,
      action: auditAction.auditResponse,
      outcome: "responded",
      details: {
        scope: query.scope,
        source: query.source,
        includedReads: query.includedReads,
        count: page.items.length,
      },
    });
    return page;
  });
}
