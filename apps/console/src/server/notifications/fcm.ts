import "server-only";

import {
  PushDeliveryError,
  type PushTarget,
} from "@oioi-bwg/server/services/notification-delivery-service";
import { GoogleAuth } from "google-auth-library";
import { z } from "zod";

import { getConsoleOrigin } from "@/shared/config/console-runtime";

import { getPushConfig, getPushCredentials } from "./config";

const maxTtlSeconds = 24 * 60 * 60;
const quotaDelayMs = 60_000;
const fcmError = z.object({
  error: z.object({ details: z.array(z.object({ errorCode: z.string().optional() })) }),
});

function retryAfterMs(header: string | null) {
  if (!header) return 0;
  if (/^\d+$/.test(header)) return Math.min(Number(header), maxTtlSeconds) * 1000;
  const date = new Date(header);
  if (!Number.isFinite(date.getTime()) || date.toUTCString() !== header) return 0;
  return Math.min(maxTtlSeconds * 1000, Math.max(0, date.getTime() - Date.now()));
}

async function checkFcmResponse(response: Response) {
  if (response.status === 404) {
    const result = fcmError.safeParse(await response.json().catch(() => null));
    if (
      result.success &&
      result.data.error.details.some((item) => item.errorCode === "UNREGISTERED")
    )
      throw new PushDeliveryError("UNREGISTERED");
    throw new PushDeliveryError("INVALID_MESSAGE");
  }

  // 본문 정리 실패로 이미 받은 접수 또는 거절 응답을 뒤집지 않는다.
  try {
    await response.body?.cancel();
  } catch {
    // 응답 본문과 네트워크 오류 원문은 보관하지 않는다.
  }
  if (response.ok) return;
  const delay = retryAfterMs(response.headers.get("retry-after"));
  switch (response.status) {
    case 429:
      throw new PushDeliveryError("QUOTA", Math.max(delay, quotaDelayMs));
    case 401:
    case 403:
      throw new PushDeliveryError("AUTHENTICATION");
    case 500:
    case 503:
      throw new PushDeliveryError("UNAVAILABLE", delay);
    case 408:
      throw new PushDeliveryError("OUTCOME_UNKNOWN");
    default:
      throw new PushDeliveryError(
        response.status >= 400 && response.status < 500 ? "INVALID_MESSAGE" : "OUTCOME_UNKNOWN",
      );
  }
}

export function createFcmSender() {
  const config = getPushConfig();
  if (!config) throw new Error("Console push is disabled");
  const auth = new GoogleAuth({
    credentials: getPushCredentials(config.projectId),
    scopes: ["https://www.googleapis.com/auth/firebase.messaging"],
    clientOptions: { transporterOptions: { timeout: 10_000, retry: false } },
  });
  const origin = getConsoleOrigin();
  const endpoint = `https://fcm.googleapis.com/v1/projects/${config.projectId}/messages:send`;
  return async (
    target: PushTarget,
    beginSubmission: () => Promise<boolean>,
    signal?: AbortSignal,
  ) => {
    if (signal?.aborted) throw new Error("Push worker stopped");
    let token: string | null | undefined;
    try {
      token = await auth.getAccessToken();
    } catch {
      throw new PushDeliveryError("AUTHENTICATION");
    }
    if (signal?.aborted) throw new Error("Push worker stopped");
    if (!token) throw new PushDeliveryError("AUTHENTICATION");
    const expiresAt = Date.parse(target.expiresAt);
    if (!Number.isFinite(expiresAt) || expiresAt - Date.now() < 1000)
      throw new PushDeliveryError("EXPIRED");
    if (!(await beginSubmission())) return;
    if (signal?.aborted) throw new PushDeliveryError("OUTCOME_UNKNOWN");
    const ttl = Math.floor((expiresAt - Date.now()) / 1000);
    if (ttl <= 0) throw new PushDeliveryError("EXPIRED");
    let response: Response;
    const timeout = AbortSignal.timeout(10_000);
    try {
      response = await fetch(endpoint, {
        method: "POST",
        redirect: "error",
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          message: {
            fid: target.fid,
            notification: { title: "작업 알림", body: "작업 결과를 확인해 주세요." },
            data: { notificationId: target.notificationId },
            webpush: {
              headers: { TTL: String(Math.min(ttl, maxTtlSeconds)) },
              notification: {
                tag: target.notificationId,
                renotify: false,
                icon: "/notification-icon.png",
              },
              fcm_options: {
                link: `${origin}/admin/notifications?notificationId=${target.notificationId}`,
              },
            },
          },
        }),
      });
    } catch {
      throw new PushDeliveryError("OUTCOME_UNKNOWN");
    }
    await checkFcmResponse(response);
  };
}
