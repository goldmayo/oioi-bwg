import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { fromDrizzle, states } from "pg-boss";
import postgres from "postgres";
import { afterAll, beforeAll, expect, test } from "vitest";

import type { Transaction } from "../../src/db";
import { createEntityId } from "../../src/db/entity-id";
import * as schema from "../../src/db/schema";
import {
  consoleJobSchemaVersion,
  createConsoleJobClient,
  pushJobSchema,
  pushQueue as queue,
  verifyConsoleJobQueue,
} from "../../src/jobs/console";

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
const migratorUrl = isolatedUrl(process.env.M9_TEST_POSTGRES_MIGRATOR_URL);
if (appUrl.host !== migratorUrl.host || appUrl.pathname !== migratorUrl.pathname) {
  throw new Error("Migrator must use the same isolated database");
}

const app = postgres(appUrl.toString(), { max: 2 });
const db = drizzle(app, { schema });
const { account, notification } = schema;
const migrator = postgres(migratorUrl.toString(), { max: 1 });
const accountId = createEntityId();
const boss = createConsoleJobClient(appUrl.toString(), { supervise: true });
const errors: Error[] = [];
boss.on("error", (error) => errors.push(error));

beforeAll(async () => {
  await boss.start();
  await verifyConsoleJobQueue(boss);
  await db.insert(account).values({ id: accountId, role: "ADMIN", status: "ACTIVE" });
});

afterAll(async () => {
  try {
    await db.delete(notification).where(eq(notification.recipientAccountId, accountId));
    await db.delete(account).where(eq(account.id, accountId));
  } finally {
    await Promise.all([boss.stop(), migrator.end(), app.end()]);
  }
  expect(errors).toEqual([]);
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
  const data = pushJobSchema.parse({ deliveryId: createEntityId() });
  const jobId = await boss.send(queueName, data, { id: data.deliveryId, db: fromDrizzle(tx, sql) });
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
  expect(jobs[0]?.data).toEqual({ deliveryId: jobId });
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

test("앱 계정으로 워커를 등록해 성공한 작업을 완료하고 구독을 종료한다", async () => {
  const data = { deliveryId: createEntityId() };
  const id = await boss.send(queue, data);
  if (!id) throw new Error("Expected a new job");
  const received: unknown[] = [];
  await boss.work(queue, async (jobs) => {
    received.push(...jobs.map((job) => job.data));
  });
  try {
    await expect.poll(async () => (await boss.getJobById(queue, id))?.state).toBe(states.completed);
    expect(received).toEqual([data]);
  } finally {
    await boss.offWork(queue, { wait: true });
  }
});

test("앱은 실패 결과와 큐 통계를 기록하되 자동으로 재발송하지 않는다", async () => {
  const jobId = await boss.send(queue, { deliveryId: createEntityId() });
  if (!jobId) throw new Error("Expected a new job");
  expect((await boss.fetch(queue))[0]?.id).toBe(jobId);
  await boss.fail(queue, jobId, { code: "TEST_REJECTION" });
  expect((await boss.getJobById(queue, jobId))?.state).toBe(states.failed);
  await boss.supervise();
  expect(errors).toEqual([]);
  const [status] =
    await app`select monitor_on, maintain_on from pgboss.queue where name = ${queue}`;
  expect(status?.monitor_on).toBeTruthy();
  expect(status?.maintain_on).toBeTruthy();
});

test("앱은 스키마·버전·큐 정책과 비동기 마이그레이션을 변경할 수 없다", async () => {
  const [roles] = await migrator`
    select pg_get_userbyid(nspowner) = current_user as owns_schema,
      not has_database_privilege(current_user, current_database(), 'create') as restricted
    from pg_namespace where nspname = 'pgboss'
  `;
  expect(roles).toEqual({ owns_schema: true, restricted: true });
  const denied = { code: "42501" };
  await expect(app`create table pgboss.forbidden (id int)`).rejects.toMatchObject(denied);
  await expect(app`update pgboss.version set version = version`).rejects.toMatchObject(denied);
  await expect(app`update pgboss.version set bam_on = now()`).rejects.toMatchObject(denied);
  await expect(app`update pgboss.queue set retry_limit = 10`).rejects.toMatchObject(denied);
  await expect(app`insert into pgboss.bam default values`).rejects.toMatchObject(denied);
  await expect(app`delete from pgboss.bam`).rejects.toMatchObject(denied);
  await expect(app`update pgboss.bam set command = 'denied'`).rejects.toMatchObject(denied);
  await expect(boss.createQueue("forbidden")).rejects.toMatchObject(denied);
});

test("일시정지된 큐의 검증은 실패하고 앱이 임의로 재개하지 않는다", async () => {
  await migrator`update pgboss.queue set paused_on = now() where name = ${queue}`;
  try {
    await expect(verifyConsoleJobQueue(boss)).rejects.toThrow("incompatible");
    expect((await boss.getQueue(queue))?.paused).toBe(true);
  } finally {
    await migrator`update pgboss.queue set paused_on = null where name = ${queue}`;
  }
});

test("미설치와 버전 불일치에서 앱이 DDL을 실행하지 않는다", async () => {
  await boss.stop();
  const client = createConsoleJobClient(appUrl.toString(), { supervise: false });
  try {
    await migrator`alter table pgboss.version rename to hidden_version`;
    try {
      await expect(client.start()).rejects.toThrow("not installed");
    } finally {
      await migrator`alter table pgboss.hidden_version rename to version`;
    }
    await migrator`update pgboss.version set version = ${consoleJobSchemaVersion - 1}`;
    await expect(client.start()).rejects.toThrow("requires migrations");
    await migrator`update pgboss.version set version = ${consoleJobSchemaVersion + 1}`;
    await client.start();
    await expect(verifyConsoleJobQueue(client)).rejects.toThrow("Unsupported");
  } finally {
    await client.stop();
    await migrator`update pgboss.version set version = ${consoleJobSchemaVersion}`;
    await boss.start();
  }
});
