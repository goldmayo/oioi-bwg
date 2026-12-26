import { consoleQuerySourceSchema } from "@oioi-bwg/contracts/console-admin";
import { auditPageSchema, auditQuerySchema } from "@oioi-bwg/contracts/console-audit";
import { listConsoleAudit } from "@oioi-bwg/server/services/console-audit-query";

import { getRequestAuthorization, type RequestAuthorization } from "@/server/auth/request-context";
import { jsonResponse, toErrorResponse } from "@/server/http/api-response";
import { assertConsoleHost } from "@/server/http/console-origin";

const headers = { "Cache-Control": "private, no-store" };

// Next의 자동 HEAD 처리가 목록을 읽고 감사 행까지 추가하지 않게 한다.
export function HEAD() {
  return new Response(null, { status: 405, headers: { ...headers, Allow: "GET" } });
}

export async function GET(request: Request) {
  let authorization: RequestAuthorization | undefined;
  try {
    assertConsoleHost(request.headers);
    authorization = await getRequestAuthorization();
    const params = new URL(request.url).searchParams;
    const values = Object.fromEntries(params);
    const query = auditQuerySchema.parse(
      params.size === Object.keys(values).length ? values : null,
    );
    const source = consoleQuerySourceSchema.parse(
      request.headers.get("X-Console-Query-Source") ?? "direct",
    );
    const page = await listConsoleAudit(authorization.context, query, source);
    return jsonResponse(auditPageSchema, page, { headers });
  } catch (error) {
    const response = toErrorResponse(error, { route: "/api/admin/audit", authorization });
    response.headers.set("Cache-Control", headers["Cache-Control"]);
    return response;
  }
}
