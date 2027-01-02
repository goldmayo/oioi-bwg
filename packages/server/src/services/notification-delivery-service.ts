import "server-only";
import { getDatabase, type Transaction } from "../db";
import {
  beginNotificationSubmission,
  findPendingDelivery,
  type DeliveryResult,
  discardPushRegistration,
  findDeliveryTarget,
  finishNotificationDelivery,
} from "../repositories/notification-delivery-repository";

export type PushTarget = NonNullable<Awaited<ReturnType<typeof findDeliveryTarget>>>;
export class PushDeliveryError extends Error {
  constructor(
    readonly code:
      | "UNREGISTERED"
      | "AUTHENTICATION"
      | "INVALID_MESSAGE"
      | "QUOTA"
      | "UNAVAILABLE"
      | "OUTCOME_UNKNOWN"
      | "EXPIRED",
    readonly retryAfterMs = 0,
  ) {
    super(code);
  }
}
export function pushRetryDelay(attempt: number, retryAfterMs: number, random = Math.random()) {
  return Math.max(
    10_000,
    retryAfterMs,
    Math.min(3600_000, 10_000 * 2 ** Math.min(attempt - 1, 9) * (0.75 + random * 0.5)),
  );
}
export type PushSender = (
  target: PushTarget,
  beginSubmission: () => Promise<boolean>,
  signal: AbortSignal,
) => Promise<void>;
type PendingDelivery = NonNullable<Awaited<ReturnType<typeof findPendingDelivery>>>;

function failureResult(
  failure: PushDeliveryError,
  submitted: boolean,
  pending: PendingDelivery,
): DeliveryResult {
  if (failure.code === "OUTCOME_UNKNOWN") {
    return { status: "OUTCOME_UNKNOWN", lastErrorCode: null };
  }
  const retryable =
    failure.code === "QUOTA" ||
    failure.code === "UNAVAILABLE" ||
    (failure.code === "AUTHENTICATION" && !submitted);
  if (retryable) {
    const next = Date.now() + pushRetryDelay(pending.attemptCount + 1, failure.retryAfterMs);
    if (next < Date.parse(pending.expiresAt)) {
      return {
        status: "PENDING",
        nextAttemptAt: new Date(next).toISOString(),
        lastErrorCode: failure.code === "AUTHENTICATION" ? "TOKEN_UNAVAILABLE" : failure.code,
      };
    }
  }
  return { status: "DISCARDED", lastErrorCode: failure.code };
}

export async function deliverNotification(
  id: string,
  send: PushSender,
  signal: AbortSignal,
  scheduleRetry: (tx: Transaction, nextAttemptAt: string) => Promise<void>,
  organizationId: string | null,
) {
  const db = getDatabase();
  signal.throwIfAborted();
  const pending = await findPendingDelivery(db, id);
  if (!pending) return;
  const { attemptCount } = pending;
  const target = await findDeliveryTarget(db, id, organizationId);
  if (!target) {
    await finishNotificationDelivery(db, id, attemptCount, "PENDING", {
      status: "DISCARDED",
      lastErrorCode: "INELIGIBLE",
    });
    return;
  }
  let submitted = false;
  let result: DeliveryResult;
  try {
    await send(
      target,
      async () => {
        if (submitted) return false;
        signal.throwIfAborted();
        submitted = await beginNotificationSubmission(db, id, attemptCount, organizationId);
        return submitted;
      },
      signal,
    );
    result = submitted
      ? { status: "ACCEPTED", acceptedAt: new Date().toISOString(), lastErrorCode: null }
      : { status: "DISCARDED", lastErrorCode: "INELIGIBLE" };
  } catch (error) {
    // 제출 경계의 DB 오류를 발송 오류로 해석하지 않는다. 커밋 결과에 따라 DB 상태가 복구를 결정한다.
    if (!submitted && !(error instanceof PushDeliveryError)) throw error;
    const failure =
      error instanceof PushDeliveryError ? error : new PushDeliveryError("OUTCOME_UNKNOWN");
    result = failureResult(failure, submitted, pending);
  }

  const expected = submitted ? "OUTCOME_UNKNOWN" : "PENDING";
  async function recordResult() {
    if (result.status !== "PENDING" && result.lastErrorCode !== "UNREGISTERED") {
      await finishNotificationDelivery(db, id, attemptCount, expected, result);
      return;
    }
    await db.transaction(async (tx) => {
      if (!(await finishNotificationDelivery(tx, id, attemptCount, expected, result))) return;
      if (result.status === "PENDING") await scheduleRetry(tx, result.nextAttemptAt);
      else await discardPushRegistration(tx, target.installationId, target.bindingVersion);
    });
  }

  // 응답이 유실되어도 같은 발송 시도의 결과만 다시 기록한다.
  try {
    await recordResult();
  } catch {
    await recordResult();
  }
  return result.status === "OUTCOME_UNKNOWN" ? result.status : result.lastErrorCode;
}
