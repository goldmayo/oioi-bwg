import { PHASE_PRODUCTION_BUILD } from "next/constants";

import {
  toSafeMethod,
  toSafeRouterKind,
  toSafeRouteType,
} from "@/server/observability/safe-server-event";

import { getSentryRuntimeConfig } from "@/shared/config/sentry";
import { readRequestObservation } from "@/shared/lib/observability-correlation";
import { getSentryRouteMetadata } from "@/shared/lib/sentry-route-metadata";

/**
 * Next.js instrumentation hook for the Node runtime.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (getSentryRuntimeConfig().enabled) await import("../sentry.server.config");
    if (
      process.env.CONSOLE_PUSH_ENABLED === "true" &&
      process.env.NEXT_PHASE !== PHASE_PRODUCTION_BUILD &&
      process.env.OIOI_EPHEMERAL_BUILD !== "true"
    ) {
      const { registerPushWorker } = await import("./server/notifications/worker");
      await registerPushWorker();
    }
  }
}

/**
 * Next.js 서버 요청 에러 자동 캡처.
 */
function readContextValue(context: unknown, key: string): unknown {
  if (typeof context !== "object" || context === null) return undefined;

  try {
    return Reflect.get(context, key);
  } catch {
    return undefined;
  }
}

/** Next.js 서버 요청 오류에서 안전한 route 종류만 관측한다. */
export async function onRequestError(
  error: unknown,
  request: Readonly<{ method: string; [key: string]: unknown }>,
  context: unknown,
) {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { reportServerError } = await import("@/server/observability/server-error-reporter");
  const route = getSentryRouteMetadata(readContextValue(context, "routePath"));
  reportServerError(error, {
    event: "next.request_error",
    source: "next-instrumentation",
    ...(route ? readRequestObservation(request.headers, route.template) : {}),
    ...(route ? { route: route.template } : {}),
    request: {
      method: toSafeMethod(request.method),
      routerKind: toSafeRouterKind(readContextValue(context, "routerKind")),
      routeType: toSafeRouteType(readContextValue(context, "routeType")),
    },
  });
}
