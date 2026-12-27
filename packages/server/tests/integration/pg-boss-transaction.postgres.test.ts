import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { fromDrizzle, PgBoss, states } from "pg-boss";
import postgres from "postgres";
import { afterAll, beforeAll, expect, test } from "vitest";

import type { Transaction } from "../../src/db";
import { createEntityId } from "../../src/db/entity-id";
import * as schema from "../../src/db/schema";

function isolatedUrl(value: string | undefined) {
  const url = new URL(value ?? "http://invalid");
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["localhost", "127.0.0.1"].includes(url.hostname) ||
    !/^\/oioi_m7_test_[a-z0-9_]+$/.test(url.pathname)
  ) {
    throw new Error("Isolated local PostgreSQL integration database required");
  }
  return url;
}

const appUrl = isolatedUrl(process.env.DATABASE_URL);
const ownerUrl = isolatedUrl(process.env.M7_TEST_POSTGRES_VERIFICATION_URL);
if (appUrl.host !== ownerUrl.host || appUrl.pathname !== ownerUrl.pathname) {
  throw new Error("Queue fixture must use the same isolated database");
}

const app = postgres(appUrl.toString(), { max: 2 });
const db = drizzle(app, { schema });
const { account, notification } = schema;
const owner = postgres(ownerUrl.toString(), { max: 1 });
const accountId = createEntityId();
const queue = "test-notification";
const options = {
  connectionString: ownerUrl.toString(),
  schema: "boss_tx_test",
  supervise: false,
  schedule: false,
};
const boss = new PgBoss({ ...options, migrate: false });

beforeAll(async () => {
  // Only the fixture installs the schema. The actual insert uses the application's Drizzle tx.
  const installer = new PgBoss(options);
  try {
    await installer.start();
    await installer.createQueue(queue);
  } finally {
    await installer.stop();
  }
  const role = owner(appUrl.username);
  await owner`grant usage on schema boss_tx_test to ${role}`;
  await owner`grant select on boss_tx_test.queue to ${role}`;
  await owner`grant select, insert on boss_tx_test.job_common to ${role}`;
  await boss.start();
  await db.insert(account).values({ id: accountId, role: "ADMIN", status: "ACTIVE" });
});

afterAll(async () => {
  try {
    await db.delete(notification).where(eq(notification.recipientAccountId, accountId));
    await db.delete(account).where(eq(account.id, accountId));
  } finally {
    await Promise.all([boss.stop(), owner.end(), app.end()]);
  }
});

function findNotification(id: string) {
  return db.select({ id: notification.id }).from(notification).where(eq(notification.id, id));
}

async function saveAndEnqueue(tx: Transaction, id: string, queueName = queue) {
  await tx.insert(notification).values({
    id,
    recipientAccountId: accountId,
    type: "WAVEFORM_SUCCEEDED",
    resourceType: "WAVEFORM_JOB",
    resourceId: createEntityId(),
    eventKey: id,
  });
  const jobId = await boss.send(queueName, { notificationId: id }, { db: fromDrizzle(tx, sql) });
  if (!jobId) throw new Error("Expected a new job");
  return jobId;
}

test("커밋 전에는 알림과 작업이 모두 숨겨지고 재시작 후 작업을 처리할 수 있다", async () => {
  const id = createEntityId();
  const jobId = await db.transaction(async (tx) => {
    const pendingJobId = await saveAndEnqueue(tx, id);
    expect(await findNotification(id)).toEqual([]);
    expect(await boss.getJobById(queue, pendingJobId)).toBeNull();
    return pendingJobId;
  });

  await boss.stop();
  await boss.start();
  expect(await findNotification(id)).toEqual([{ id }]);
  const jobs = await boss.fetch(queue);
  expect(jobs).toHaveLength(1);
  expect(jobs[0]?.id).toBe(jobId);
  expect(jobs[0]?.data).toEqual({ notificationId: id });
  await boss.complete(queue, jobId);
  expect((await boss.getJobById(queue, jobId))?.state).toBe(states.completed);
});

test("작업 등록 직후 업무가 실패하면 알림과 작업이 함께 롤백된다", async () => {
  const id = createEntityId();
  const failure = new Error("Abort after enqueue");
  let rolledBackJobId = "";
  await expect(
    db.transaction(async (tx) => {
      rolledBackJobId = await saveAndEnqueue(tx, id);
      throw failure;
    }),
  ).rejects.toBe(failure);
  expect(await findNotification(id)).toEqual([]);
  expect(await boss.getJobById(queue, rolledBackJobId)).toBeNull();
});

test("큐가 없어 등록에 실패하면 알림만 저장되지 않는다", async () => {
  const id = createEntityId();
  await expect(
    db.transaction((tx) => saveAndEnqueue(tx, id, "missing-queue")),
  ).rejects.toMatchObject({
    code: "PGBOSS_QUEUE_NOT_FOUND",
  });
  expect(await findNotification(id)).toEqual([]);
});
