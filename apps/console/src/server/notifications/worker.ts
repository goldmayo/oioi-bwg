import "server-only";

import { startPushWorker, stopPushWorker } from "@oioi-bwg/server/jobs/push";

import { reportServerError } from "@/server/observability/server-error-reporter";

import { getNotificationOrganizationId } from "./config";
import { createFcmSender } from "./fcm";

const runtime = globalThis as typeof globalThis & {
  __oioiPushRegistration?: Promise<void>;
};

function report(code: string) {
  if (code === "QUEUE") {
    reportServerError(new Error("Console push queue error"), {
      event: "notification.queue_error",
      source: "notification-queue",
    });
  } else {
    reportServerError(new Error("Console push delivery failed"), {
      event: "notification.dispatch_failed",
      source: "notification-worker",
    });
  }
}

function stop() {
  process.off("SIGINT", stop);
  process.off("SIGTERM", stop);
  // Next가 HTTP 종료와 프로세스 종료를 맡는다. 강제 종료 시의 복구는 큐와 제출 기록에 의존한다.
  void stopPushWorker().catch(() => report("QUEUE"));
}

async function start() {
  const organizationId = getNotificationOrganizationId();
  if (organizationId === undefined) return;
  await startPushWorker(createFcmSender(), report, organizationId);
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}

export function registerPushWorker() {
  return (runtime.__oioiPushRegistration ??= start().catch(() => {
    delete runtime.__oioiPushRegistration;
    report("QUEUE");
    throw new Error("Console push worker startup failed");
  }));
}
