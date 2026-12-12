import "server-only";

import type { RequestAuthorization } from "@/server/auth/request-context";

import { type RequestObservation, toSafeRequestId } from "@/shared/lib/observability-correlation";
import { getSentryRouteMetadata } from "@/shared/lib/sentry-route-metadata";

import { serverLog } from "./structured-log";

const reasons = [
  "no_valid_identity",
  "mfa_proof_missing",
  "invalid_identity",
  "authorization_facts_missing",
  "account_inactive",
  "admin_role_required",
  "mfa_disabled",
  "mfa_version_mismatch",
  "credentials_rejected",
  "unknown",
] as const;
const credentialsReported = new WeakSet<Error>();
const outcomes = [
  "response_created",
  "login_redirect_requested",
  "access_denied_requested",
  "action_rejection_returned",
  "unknown",
] as const;
const sources = ["admin-rsc", "api-route-handler", "upload-album-image-action", "auth-js"] as const;

/** request-cached 객체의 작은 enum만 읽는다. 사용자/context 원문이나 Sentry 호출은 기록하지 않는다. */
export function logAuthRejection(
  authorization: RequestAuthorization | undefined,
  outcome: (typeof outcomes)[number],
  source: (typeof sources)[number],
  options: { status?: 401 | 403; route?: string; requestId?: string; credentials?: boolean } = {},
) {
  if (authorization?.rejectionLogged) return;
  if (authorization) authorization.rejectionLogged = true;
  const decision = options.credentials ? "credentials_rejected" : authorization?.decision;
  const reason = reasons.find((candidate) => candidate === decision) ?? "unknown";
  const route = getSentryRouteMetadata(options.route ?? authorization?.observation?.route);
  const requestId = toSafeRequestId(options.requestId ?? authorization?.observation?.requestId);
  const status = options.status;
  try {
    serverLog.info({
      ...(requestId ? { request_id: requestId } : {}),
      event: "auth.rejected",
      source: sources.includes(source) ? source : "unknown",
      reason,
      handling: "handled",
      outcome: outcomes.includes(outcome) ? outcome : "unknown",
      ...(status === 401 || status === 403 ? { "http.status_code": status } : {}),
      ...(route ? { route: { template: route.template }, operation: route.operation } : {}),
    });
  } catch {
    // 출력 실패가 인증 거절 응답을 바꾸거나 재시도 로그를 만들지 않게 한다.
  }
}

export function logCredentialsRejection(error: Error, observation: RequestObservation = {}) {
  if (credentialsReported.has(error)) return;
  credentialsReported.add(error);
  logAuthRejection(undefined, "unknown", "auth-js", {
    credentials: true,
    route: "/api/auth/[...nextauth]",
    ...observation,
  });
}
