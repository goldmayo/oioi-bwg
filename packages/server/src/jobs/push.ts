import "server-only";

import { sql } from "drizzle-orm";
import { fromDrizzle, type PgBoss } from "pg-boss";
import type { z } from "zod";
import type { Transaction } from "../db";
import { createConsoleJobClient, pushJobSchema, pushQueue, verifyConsoleJobQueue } from "./console";

const runtime = globalThis as typeof globalThis & {
  __oioiPushProducer?: Promise<PgBoss>;
  __oioiPushQueueErrorReporter?: () => void;
};

export function setPushQueueErrorReporter(report: () => void) {
  runtime.__oioiPushQueueErrorReporter = report;
}

async function startProducer() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const boss = createConsoleJobClient(url, { supervise: false });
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
  const producer = (runtime.__oioiPushProducer ??= startProducer());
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
      return { id: data.deliveryId, data };
    });
    const ids = await boss.insert(pushQueue, jobs, { db: fromDrizzle(tx, sql), returnId: true });
    // 충돌한 행은 예외 없이 빠지므로 일부만 등록된 경우에도 업무를 되돌린다.
    if (ids?.length === jobs.length) return;
  } catch {
    // DB 예외의 쿼리·인자와 연결 정보는 전달하지 않는다.
  }
  throw new Error("Failed to enqueue Console push deliveries");
}
