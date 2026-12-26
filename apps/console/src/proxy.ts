import { randomUUID } from "node:crypto";

import { NextRequest, NextResponse } from "next/server";

import { getConsoleAuthMode } from "@/shared/config/console-runtime";
import {
  INTERNAL_REQUEST_ID,
  INTERNAL_ROUTE_TEMPLATE,
} from "@/shared/lib/observability-correlation";
import { getSentryRouteMetadata } from "@/shared/lib/sentry-route-metadata";

/** 외부 값을 재사용하지 않고 관리 네트워크 요청마다 새 관측 ID를 발급한다. */
export function proxy(request: NextRequest) {
  const requestId = randomUUID();
  let closed: boolean;
  try {
    const notice =
      request.nextUrl.pathname === "/admin-login" && ["GET", "HEAD"].includes(request.method);
    closed = getConsoleAuthMode().mode === "disabled" && !notice;
  } catch {
    // 설정 오류는 readiness에서도 보고한다. 요청에 설정 원문을 포함하지 않는다.
    closed = true;
  }
  if (closed)
    return new NextResponse(null, {
      status: 503,
      headers: { "Cache-Control": "no-store", "X-Request-ID": requestId },
    });
  const headers = new Headers(request.headers);
  headers.delete("x-request-id");
  headers.set(INTERNAL_REQUEST_ID, requestId);
  const route = getSentryRouteMetadata(request.nextUrl.pathname);
  if (route) headers.set(INTERNAL_ROUTE_TEMPLATE, route.template);
  else headers.delete(INTERNAL_ROUTE_TEMPLATE);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("X-Request-ID", requestId);
  return response;
}
export const config = {
  matcher: [
    "/",
    "/admin-access",
    "/admin-invite",
    "/admin-recover",
    "/admin-accounts",
    "/admin-audit",
    "/admin/:path*",
    "/admin-login",
    "/operator-connect",
    "/api/admin/:path*",
    "/api/auth/:path*",
    "/api/operator/:path*",
  ],
};
