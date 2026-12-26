import "server-only";

import {
  auditPageSchema,
  type AuditQuery,
  type AuditEntry,
} from "@oioi-bwg/contracts/console-audit";
import type { ConsoleQuerySource } from "@oioi-bwg/contracts/console-admin";
import type { RequestContext } from "../auth/request-context";
import { AppError } from "../errors/app-error";
import { listAuditEvents } from "../repositories/console-audit-query-repository";
import { listBusinessHistory } from "../repositories/console-audit-history-repository";
import { readAuditedPage } from "./console-access-audit";
import { projectAudit, projectBusiness } from "./console-audit-projection";

const pageSize = 25;
type Position = Pick<AuditEntry, "at" | "id" | "origin">;

function newestFirst(left: Position, right: Position) {
  for (const key of ["at", "id", "origin"] as const) {
    if (left[key] !== right[key]) return left[key] > right[key] ? -1 : 1;
  }
  return 0;
}

export async function listConsoleAudit(
  ctx: RequestContext,
  query: AuditQuery,
  source: ConsoleQuerySource,
) {
  try {
    return await readAuditedPage(
      ctx,
      {
        scope: query.scope,
        source,
        includedReads:
          query.reads === "include" && (query.scope === "all" || query.scope === "access"),
      },
      async (tx, organizationId) => {
        // 보완 이벤트와 기존 원장을 같은 시점에 읽는다. 조회 자체의 기록은 페이지 확정 후 추가된다.
        await tx.setTransaction({ isolationLevel: "repeatable read" });
        const events = await listAuditEvents(tx, organizationId, query, pageSize + 1);
        const history = await listBusinessHistory(tx, organizationId, query, pageSize + 1);
        const rows = [...events.map(projectAudit), ...history.map(projectBusiness)].sort(
          newestFirst,
        );
        const items = rows.slice(0, pageSize);
        const last = items.at(-1);
        const nextCursor =
          last && rows.length > pageSize ? [last.at, last.id, last.origin].join("~") : null;
        return auditPageSchema.parse({ items, nextCursor });
      },
    );
  } catch (error) {
    if (error instanceof AppError) throw error;
    // DB 파라미터나 오염된 이력의 Zod 상세를 요청 오류/진단으로 반환하지 않는다.
    throw new Error("CONSOLE_AUDIT_QUERY_FAILED");
  }
}
