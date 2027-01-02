import "server-only";

import { sql } from "drizzle-orm";
import { fromDrizzle, type PgBoss } from "pg-boss";
import type { z } from "zod";
import { getDatabase, type Transaction } from "../db";
import { findPushHandoffGaps, preparePushHandoff } from "../repositories/push-handoff-repository";
import { deliverNotification, type PushSender } from "../services/notification-delivery-service";
import { createConsoleJobClient, pushJobSchema, pushQueue, verifyConsoleJobQueue } from "./console";

const runtime = globalThis as typeof globalThis & {
  __oioiPushProducer?: Promise<PgBoss>;
  __oioiPushWorker?: Promise<PgBoss>;
  __oioiPushQueueErrorReporter?: () => void;
};

export function setPushQueueErrorReporter(report: () => void) {
  runtime.__oioiPushQueueErrorReporter = report;
}

// 작업 중단·DB 오류 복구용이다. FCM의 명시적 거절은 발송 정책의 다음 시각으로 예약한다.
const pushJobOptions = { expireInSeconds: 60, retryLimit: 3, retryDelay: 30 };

async function startClient(supervise: boolean) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const boss = createConsoleJobClient(url, { supervise });
  boss.on("error", () => runtime.__oioiPushQueueErrorReporter?.());
  try {
    await boss.start();
    await verifyConsoleJobQueue(boss);
    return boss;
  } catch (error) {
    await boss.stop();
    throw error;
  }
}

async function getProducer() {
  if (runtime.__oioiPushWorker) return runtime.__oioiPushWorker;
  const producer = (runtime.__oioiPushProducer ??= startClient(false));
  try {
    return await producer;
  } catch (error) {
    if (runtime.__oioiPushProducer === producer) delete runtime.__oioiPushProducer;
    throw error;
  }
}

export async function stopPushProducer() {
  const producer = runtime.__oioiPushProducer;
  delete runtime.__oioiPushProducer;
  const boss = await producer;
  await boss?.stop();
}

export async function enqueuePushDeliveries(
  tx: Transaction,
  deliveries: readonly z.input<typeof pushJobSchema>[],
) {
  if (!deliveries.length || process.env.CONSOLE_PUSH_ENABLED !== "true") return;
  try {
    const boss = await getProducer();
    const jobs = deliveries.map((delivery) => {
      const data = pushJobSchema.parse(delivery);
      return { ...pushJobOptions, id: data.deliveryId, data };
    });
    const ids = await boss.insert(pushQueue, jobs, { db: fromDrizzle(tx, sql), returnId: true });
    // 충돌한 행은 예외 없이 빠지므로 일부만 등록된 경우에도 업무를 되돌린다.
    if (ids?.length === jobs.length) return;
  } catch {
    // DB 예외의 쿼리·인자와 연결 정보는 전달하지 않는다.
  }
  throw new Error("Failed to enqueue Console push deliveries");
}

/** 신규 예약과 누락 복구는 종료된 작업의 ID를 재사용하지 않는다. */
async function schedulePush(boss: PgBoss, tx: Transaction, deliveryId: string, startAfter: string) {
  const id = await boss.send(pushQueue, pushJobSchema.parse({ deliveryId }), {
    ...pushJobOptions,
    startAfter: new Date(startAfter),
    db: fromDrizzle(tx, sql),
  });
  if (!id) throw new Error("Push scheduling failed");
}

export async function reconcilePushDeliveries(boss: PgBoss) {
  await getDatabase().transaction(async (tx) => {
    await preparePushHandoff(tx);
    const gaps = await findPushHandoffGaps(tx);
    for (const gap of gaps) {
      if (gap.copies > 1) throw new Error("Duplicate pending push jobs");
      if (gap.blocked) throw new Error("Blocked pending push job");
      if (!gap.job) {
        await schedulePush(boss, tx, gap.id, gap.scheduled);
      } else {
        // 기존 예약 ID를 보존하면서 구 작업 설정과 이른 실행 시각을 보정한다.
        await boss.update(pushQueue, undefined, {
          ...pushJobOptions,
          id: gap.job,
          startAfter: new Date(gap.scheduled),
          db: fromDrizzle(tx, sql),
        });
      }
    }
    if (gaps.length && (await findPushHandoffGaps(tx)).length)
      throw new Error("Incomplete push handoff");
  });
}

async function registerWorker(
  send: PushSender,
  report: (code: string) => void,
  organizationId: string | null,
) {
  setPushQueueErrorReporter(() => report("QUEUE"));
  const boss = await startClient(true);
  try {
    await reconcilePushDeliveries(boss);
    await boss.work(
      pushQueue,
      { batchSize: 1, pollingIntervalSeconds: 1, perJobResults: true },
      async ([job]) => {
        if (!job) return [];
        const input = pushJobSchema.safeParse(job.data);
        if (!input.success) {
          report("QUEUE");
          return [{ id: job.id, status: "deadletter", output: { code: "INVALID_INPUT" } }];
        }
        const { deliveryId } = input.data;
        try {
          const code = await deliverNotification(
            deliveryId,
            send,
            job.signal,
            async (tx, at) => {
              // 중단 시 이전 active 작업과 다음 예약이 함께 남지 않게 같은 시도를 완료한다.
              const done = await boss.complete(pushQueue, job, null, { db: fromDrizzle(tx, sql) });
              if (done.affected !== 1) throw new Error("Push attempt is no longer active");
              await schedulePush(boss, tx, deliveryId, at);
            },
            organizationId,
          );
          if (code) report(code);
          return [{ id: job.id, status: "completed" }];
        } catch {
          report("QUEUE");
          return [{ id: job.id, status: "failed", output: { code: "PROCESSING_FAILED" } }];
        }
      },
    );
    return boss;
  } catch {
    await boss.stop();
    throw new Error("Push worker registration failed");
  }
}

export async function startPushWorker(
  send: PushSender,
  report: (code: string) => void,
  organizationId: string | null,
) {
  if (process.env.CONSOLE_PUSH_ENABLED !== "true" || process.env.OIOI_EPHEMERAL_BUILD === "true")
    return;
  const worker = (runtime.__oioiPushWorker ??= registerWorker(send, report, organizationId));
  try {
    await worker;
  } catch {
    if (runtime.__oioiPushWorker === worker) delete runtime.__oioiPushWorker;
    throw new Error("Push worker startup failed");
  }
}

export async function stopPushWorker() {
  const worker = runtime.__oioiPushWorker;
  if (worker) {
    const boss = await worker;
    await boss.stop({ graceful: true, timeout: 25_000 });
    delete runtime.__oioiPushWorker;
  }
  await stopPushProducer();
  delete runtime.__oioiPushQueueErrorReporter;
}
