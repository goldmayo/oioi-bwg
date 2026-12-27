import "server-only";
import { getDatabase, type Database } from "../db";
import { createEntityId } from "../db/entity-id";
import {
  beginNotificationSubmission,
  claimNotificationDelivery,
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
type Sender = (target: PushTarget, beginSubmission: () => Promise<boolean>) => Promise<void>;
type ClaimedDelivery = NonNullable<Awaited<ReturnType<typeof claimNotificationDelivery>>>;

function failureResult(
  failure: PushDeliveryError,
  submitted: boolean,
  pending: ClaimedDelivery,
): DeliveryResult {
  if (failure.code === "OUTCOME_UNKNOWN") {
    return { status: "OUTCOME_UNKNOWN", lastErrorCode: null };
  }
  const retryable =
    failure.code === "QUOTA" ||
    failure.code === "UNAVAILABLE" ||
    (failure.code === "AUTHENTICATION" && !submitted);
  if (retryable) {
    const next = Date.now() + pushRetryDelay(pending.attemptCount, failure.retryAfterMs);
    if (next < Date.parse(pending.expiresAt)) {
      return {
        status: "PENDING",
        nextAttemptAt: new Date(next).toISOString(),
        lastErrorCode: failure.code,
      };
    }
  }
  return { status: "DISCARDED", lastErrorCode: failure.code };
}

async function deliver(
  db: Database,
  pending: ClaimedDelivery,
  leaseToken: string,
  target: PushTarget,
  send: Sender,
) {
  let submitted = false;
  let result: DeliveryResult;
  try {
    await send(target, async () => {
      if (submitted) return false;
      submitted = await beginNotificationSubmission(db, pending.id, leaseToken);
      return submitted;
    });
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
    if (result.lastErrorCode !== "UNREGISTERED") {
      await finishNotificationDelivery(db, pending.id, leaseToken, expected, result);
      return;
    }
    await db.transaction(async (tx) => {
      if (await finishNotificationDelivery(tx, pending.id, leaseToken, expected, result)) {
        await discardPushRegistration(tx, target.installationId, target.bindingVersion);
      }
    });
  }

  // 첫 저장의 응답만 유실되어도 같은 임대 토큰의 조건부 기록만 한 번 더 시도한다.
  try {
    await recordResult();
  } catch {
    await recordResult();
  }
  return result;
}

export async function dispatchNotifications(
  send: Sender,
  onError: (code: string) => void = () => {},
) {
  const db = getDatabase();
  let processed = 0;
  for (; processed < 20; processed++) {
    const leaseToken = createEntityId();
    const pending = await claimNotificationDelivery(db, leaseToken);
    if (!pending) break;
    const target = await findDeliveryTarget(db, pending.id, leaseToken);
    if (!target) {
      await finishNotificationDelivery(db, pending.id, leaseToken, "PENDING", {
        status: "DISCARDED",
        lastErrorCode: "INELIGIBLE",
      });
      continue;
    }
    const result = await deliver(db, pending, leaseToken, target, send);
    if (result.status === "OUTCOME_UNKNOWN") onError(result.status);
    else if (result.lastErrorCode) onError(result.lastErrorCode);
  }
  return processed;
}
