import { drizzle } from "drizzle-orm/postgres-js";
import { and, eq, inArray } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { createEntityId } from "../../src/db/entity-id";
import * as schema from "../../src/db/schema";
import { createConsoleJobClient, pushQueue } from "../../src/jobs/console";
import {
  enqueuePushDeliveries,
  reconcilePushDeliveries,
  startPushWorker,
  stopPushWorker,
} from "../../src/jobs/push";
import * as deliveryRepository from "../../src/repositories/notification-delivery-repository";
import {
  deliverNotification,
  PushDeliveryError,
  type PushSender,
  type PushTarget,
} from "../../src/services/notification-delivery-service";
vi.mock("../../src/db", () => ({ getDatabase: () => db }));
const url = new URL(process.env.DATABASE_URL ?? "http://invalid");
if (
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  !/^\/oioi_m7_test_[a-z0-9_]+$/.test(url.pathname)
)
  throw new Error("Isolated local delivery database required");
const client = postgres(url.toString(), { max: 4 });
const db = drizzle(client, { schema });
const accountId = createEntityId();
const notificationIds: string[] = [];
const installationIds: string[] = [];
const future = () => new Date(Date.now() + 3600_000).toISOString();
beforeAll(async () => {
  await db.insert(schema.account).values({ id: accountId, role: "ADMIN", status: "ACTIVE" });
  await db.insert(schema.adminMfa).values({
    accountId,
    encryptedSecret: "fixture",
    enabledAt: new Date().toISOString(),
    lastUsedStep: 1,
    version: 1,
  });
});
afterEach(async () => {
  if (notificationIds.length) {
    await client`delete from pgboss.job_common where name = ${pushQueue}
      and data->>'deliveryId' in (select id::text from notification_delivery
        where notification_id = any(${notificationIds}::uuid[]))`;
    await db
      .delete(schema.notificationDelivery)
      .where(inArray(schema.notificationDelivery.notificationId, notificationIds));
    await db.delete(schema.notification).where(inArray(schema.notification.id, notificationIds));
  }
  if (installationIds.length)
    await db
      .delete(schema.pushInstallation)
      .where(inArray(schema.pushInstallation.id, installationIds));
  notificationIds.length = 0;
  installationIds.length = 0;
});
afterAll(async () => {
  await db.delete(schema.adminMfa).where(eq(schema.adminMfa.accountId, accountId));
  await db.delete(schema.account).where(eq(schema.account.id, accountId));
  await client.end();
});
async function fixture(count = 1) {
  const [notification] = await db
    .insert(schema.notification)
    .values({
      recipientAccountId: accountId,
      type: "WAVEFORM_SUCCEEDED",
      resourceType: "WAVEFORM_JOB",
      resourceId: createEntityId(),
      eventKey: createEntityId(),
    })
    .returning();
  notificationIds.push(notification!.id);
  const installations = await db
    .insert(schema.pushInstallation)
    .values(
      Array.from({ length: count }, () => ({
        fid: `c${createEntityId().replaceAll("-", "")}`,
        accountId,
        mfaVersion: 1,
        expiresAt: future(),
      })),
    )
    .returning();
  installationIds.push(...installations.map((row) => row.id));
  const rows = await db
    .insert(schema.notificationDelivery)
    .values(
      installations.map((installation) => ({
        notificationId: notification!.id,
        installationId: installation.id,
        bindingVersion: 1,
        expiresAt: future(),
      })),
    )
    .returning();
  return { notification: notification!, installations, rows };
}

type ScheduleRetry = Parameters<typeof deliverNotification>[3];
function deliver(id: string, send: PushSender, scheduleRetry: ScheduleRetry = vi.fn()) {
  return deliverNotification(id, send, new AbortController().signal, scheduleRetry, null);
}

test("두 워커가 같은 시도를 동시에 준비해도 한 번만 제출하고 늦은 결과는 반영하지 않는다", async () => {
  const { rows } = await fixture();
  const id = rows[0]!.id;
  const submit = vi.fn();
  let ready = 0;
  let release!: () => void;
  const bothReady = new Promise<void>((resolve) => {
    release = resolve;
  });
  const send: PushSender = async (_target, begin) => {
    if (++ready === 2) release();
    await bothReady;
    if (await begin()) await submit();
  };
  await Promise.all([deliver(id, send), deliver(id, send)]);
  expect(submit).toHaveBeenCalledTimes(1);
  expect(await readDelivery(id)).toMatchObject({ status: "ACCEPTED", attemptCount: 1 });
});

test.each(["before", "preparing", "submitted"] as const)(
  "워커 중단 시 제출 경계를 넘은 경우에만 재제출을 차단한다 (%s)",
  async (phase) => {
    const { rows } = await fixture();
    const id = rows[0]!.id;
    const controller = new AbortController();
    const stopped = new Error("stopped");
    if (phase === "before") controller.abort(stopped);
    const schedule = vi.fn();
    const send = vi.fn<PushSender>(async (_target, begin, signal) => {
      if (phase === "preparing") controller.abort(stopped);
      if (await begin()) controller.abort(stopped);
      signal.throwIfAborted();
    });
    const run = deliverNotification(id, send, controller.signal, schedule, null);
    if (phase === "submitted") await expect(run).resolves.toBe("OUTCOME_UNKNOWN");
    else await expect(run).rejects.toBe(stopped);
    expect(send).toHaveBeenCalledTimes(phase === "before" ? 0 : 1);
    expect(schedule).not.toHaveBeenCalled();
    expect(await readDelivery(id)).toMatchObject(
      phase === "submitted"
        ? { status: "OUTCOME_UNKNOWN", attemptCount: 1 }
        : { status: "PENDING", attemptCount: 0 },
    );
    const submit = vi.fn();
    await deliver(id, afterSubmission(submit));
    expect(submit).toHaveBeenCalledTimes(phase === "submitted" ? 0 : 1);
  },
);

test("직전 시도의 늦은 접수 응답은 다음 시도 결과를 덮어쓰지 않는다", async () => {
  const { rows } = await fixture();
  const id = rows[0]!.id;
  const { beginNotificationSubmission, finishNotificationDelivery } = deliveryRepository;
  expect(await beginNotificationSubmission(db, id, 0, null)).toBe(true);
  expect(
    await finishNotificationDelivery(db, id, 0, "OUTCOME_UNKNOWN", {
      status: "PENDING",
      nextAttemptAt: "2000-01-01T00:00:00Z",
      lastErrorCode: "QUOTA",
    }),
  ).toBe(true);
  expect(await beginNotificationSubmission(db, id, 0, null)).toBe(false);
  expect(await beginNotificationSubmission(db, id, 1, null)).toBe(true);
  expect(
    await finishNotificationDelivery(db, id, 0, "OUTCOME_UNKNOWN", {
      status: "ACCEPTED",
      acceptedAt: new Date().toISOString(),
      lastErrorCode: null,
    }),
  ).toBe(false);
  expect(await readDelivery(id)).toMatchObject({
    status: "OUTCOME_UNKNOWN",
    attemptCount: 2,
    acceptedAt: null,
  });
});
test("일시 실패를 영속 재시도하고 FCM 접수 후에도 알림은 미읽음이다", async () => {
  const { rows, notification } = await fixture();
  const sender = vi.fn().mockRejectedValueOnce(new PushDeliveryError("QUOTA", 60_000));
  const schedule = vi.fn<ScheduleRetry>().mockResolvedValue(undefined);
  await deliver(rows[0]!.id, afterSubmission(sender), schedule);
  const [pending] = await db
    .select()
    .from(schema.notificationDelivery)
    .where(eq(schema.notificationDelivery.id, rows[0]!.id));
  expect(pending).toMatchObject({
    status: "PENDING",
    attemptCount: 1,
    lastErrorCode: "QUOTA",
  });
  expect(new Date(pending!.nextAttemptAt).getTime()).toBeGreaterThan(Date.now() + 50_000);
  expect(schedule).toHaveBeenCalledTimes(1);
  expect(Date.parse(schedule.mock.calls[0]![1])).toBe(Date.parse(pending!.nextAttemptAt));
  await deliver(pending!.id, afterSubmission(sender), schedule);
  expect(sender).toHaveBeenCalledTimes(1);
  expect(schedule).toHaveBeenCalledTimes(1);
  await db
    .update(schema.notificationDelivery)
    .set({ nextAttemptAt: "2000-01-01T00:00:00Z" })
    .where(eq(schema.notificationDelivery.id, pending!.id));
  await deliver(pending!.id, afterSubmission(sender), schedule);
  expect(sender).toHaveBeenCalledTimes(2);
  const [accepted] = await db
    .select()
    .from(schema.notificationDelivery)
    .where(eq(schema.notificationDelivery.id, pending!.id));
  expect(accepted).toMatchObject({ status: "ACCEPTED", attemptCount: 2 });
  expect(accepted!.acceptedAt).not.toBeNull();
  expect(
    (
      await db.select().from(schema.notification).where(eq(schema.notification.id, notification.id))
    )[0]!.readAt,
  ).toBeNull();
});
test("여러 기기의 부분 실패를 독립 처리하고 무효 등록만 해제한다", async () => {
  const { rows, installations } = await fixture(2);
  const send = afterSubmission(async (target) => {
    if (target.installationId === installations[1]!.id) throw new PushDeliveryError("UNREGISTERED");
  });
  await Promise.all(rows.map((row) => deliver(row.id, send)));
  const result = await db
    .select()
    .from(schema.notificationDelivery)
    .where(
      inArray(
        schema.notificationDelivery.id,
        rows.map((row) => row.id),
      ),
    );
  expect(result.map((row) => row.status).sort()).toEqual(["ACCEPTED", "DISCARDED"]);
  expect(
    (
      await db
        .select()
        .from(schema.pushInstallation)
        .where(eq(schema.pushInstallation.id, installations[1]!.id))
    )[0]!.enabled,
  ).toBe(false);
});
function afterSubmission(submit: (target: PushTarget) => Promise<void>) {
  return async (target: PushTarget, begin: () => Promise<boolean>) => {
    if (await begin()) await submit(target);
  };
}

async function readDelivery(id: string) {
  const [row] = await db
    .select()
    .from(schema.notificationDelivery)
    .where(eq(schema.notificationDelivery.id, id));
  return row!;
}

test("FCM 접수 직후 중단되면 재시작해도 다시 보내지 않는다", async () => {
  const { notification, rows } = await fixture();
  const id = rows[0]!.id;
  expect(await deliveryRepository.beginNotificationSubmission(db, id, 0, null)).toBe(true);
  expect(await deliveryRepository.beginNotificationSubmission(db, id, 0, null)).toBe(false);
  const sender = vi.fn().mockResolvedValue(undefined);
  await sender();
  await deliver(id, afterSubmission(sender));
  expect(sender).toHaveBeenCalledTimes(1);
  expect(await readDelivery(id)).toMatchObject({
    status: "OUTCOME_UNKNOWN",
    acceptedAt: null,
    stoppedAt: expect.any(String),
  });
  expect(
    await db
      .select()
      .from(schema.notification)
      .where(
        and(
          eq(schema.notification.id, notification.id),
          eq(schema.notification.recipientAccountId, accountId),
        ),
      ),
  ).toHaveLength(1);
});

test.each(["binding", "expiry", "suspension", "role", "mfa"] as const)(
  "처리 전과 제출 직전에 수신 자격을 잃으면 전송하지 않고 내역은 보존한다 (%s)",
  async (variant) => {
    for (const timing of ["before", "submitting"] as const) {
      const { rows, installations, notification } = await fixture();
      const id = rows[0]!.id;
      async function revoke() {
        switch (variant) {
          case "binding":
            return db
              .update(schema.pushInstallation)
              .set({ bindingVersion: 2 })
              .where(eq(schema.pushInstallation.id, installations[0]!.id));
          case "expiry":
            return db
              .update(schema.notificationDelivery)
              .set({ expiresAt: "2000-01-01T00:00:00Z" })
              .where(eq(schema.notificationDelivery.id, id));
          case "suspension":
            return db
              .update(schema.account)
              .set({ status: "SUSPENDED" })
              .where(eq(schema.account.id, accountId));
          case "role":
            return db
              .update(schema.account)
              .set({ role: "USER" })
              .where(eq(schema.account.id, accountId));
          case "mfa":
            return db
              .update(schema.adminMfa)
              .set({ version: 2 })
              .where(eq(schema.adminMfa.accountId, accountId));
        }
      }
      const submit = vi.fn();
      const send = vi.fn<PushSender>(async (_target, begin) => {
        if (timing === "submitting") await revoke();
        if (await begin()) await submit();
      });
      try {
        if (timing === "before") await revoke();
        await deliver(id, send);
      } finally {
        if (variant === "role" || variant === "suspension")
          await db
            .update(schema.account)
            .set({ status: "ACTIVE", role: "ADMIN" })
            .where(eq(schema.account.id, accountId));
        if (variant === "mfa")
          await db
            .update(schema.adminMfa)
            .set({ version: 1 })
            .where(eq(schema.adminMfa.accountId, accountId));
      }
      expect(send).toHaveBeenCalledTimes(timing === "submitting" ? 1 : 0);
      expect(submit).not.toHaveBeenCalled();
      expect(await readDelivery(id)).toMatchObject({
        status: "DISCARDED",
        lastErrorCode: "INELIGIBLE",
        stoppedAt: expect.any(String),
      });
      expect(
        await db
          .select()
          .from(schema.notification)
          .where(eq(schema.notification.id, notification.id)),
      ).toHaveLength(1);
    }
  },
);

test.each(["write", "ack"] as const)(
  "제출 직전 DB 오류는 커밋 여부에 따라 복구한다 (%s)",
  async (failure) => {
    const { rows } = await fixture();
    const sender = vi.fn();
    const original = deliveryRepository.beginNotificationSubmission;
    const mark = vi
      .spyOn(deliveryRepository, "beginNotificationSubmission")
      .mockImplementationOnce(async (...args) => {
        if (failure === "ack") await original(...args);
        throw new Error("write failed");
      });
    try {
      await expect(deliver(rows[0]!.id, afterSubmission(sender))).rejects.toThrow("write failed");
      expect(sender).not.toHaveBeenCalled();
    } finally {
      mark.mockRestore();
    }
    const id = rows[0]!.id;
    expect((await readDelivery(id)).status).toBe(failure === "ack" ? "OUTCOME_UNKNOWN" : "PENDING");
    await deliver(id, afterSubmission(sender));
    expect(sender).toHaveBeenCalledTimes(failure === "ack" ? 0 : 1);
    expect((await readDelivery(id)).status).toBe(
      failure === "ack" ? "OUTCOME_UNKNOWN" : "ACCEPTED",
    );
  },
);

test("응답 유실은 자동 재제출하지 않고 오류 원문을 보존하지 않는다", async () => {
  const { rows } = await fixture();
  const sender = vi.fn().mockRejectedValue(new Error("sensitive-network-detail"));
  const id = rows[0]!.id;
  const schedule = vi.fn();
  await expect(deliver(id, afterSubmission(sender), schedule)).resolves.toBe("OUTCOME_UNKNOWN");
  await expect(deliver(id, afterSubmission(sender), schedule)).resolves.toBeUndefined();
  expect(sender).toHaveBeenCalledTimes(1);
  expect(schedule).not.toHaveBeenCalled();
  expect(await readDelivery(rows[0]!.id)).toMatchObject({
    status: "OUTCOME_UNKNOWN",
    acceptedAt: null,
    lastErrorCode: null,
    stoppedAt: expect.any(String),
  });
});

test.each([
  ["AUTHENTICATION", false, 0, "PENDING"],
  ["AUTHENTICATION", true, 0, "DISCARDED"],
  ["UNAVAILABLE", true, 120_000, "PENDING"],
  ["UNAVAILABLE", true, 7200_000, "DISCARDED"],
  ["INVALID_MESSAGE", true, 0, "DISCARDED"],
  ["OUTCOME_UNKNOWN", true, 0, "OUTCOME_UNKNOWN"],
] as const)("%s 제출 여부 %s 지연 %i → %s", async (code, submitted, delay, status) => {
  const { rows } = await fixture();
  const sender = vi.fn();
  const before = Date.now();
  const schedule = vi.fn<ScheduleRetry>().mockResolvedValue(undefined);
  await deliver(
    rows[0]!.id,
    async (_target, begin) => {
      if (submitted && (await begin())) await sender();
      throw new PushDeliveryError(code, delay);
    },
    schedule,
  );
  expect(sender).toHaveBeenCalledTimes(submitted ? 1 : 0);
  const row = await readDelivery(rows[0]!.id);
  expect(row.status).toBe(status);
  expect(row.acceptedAt).toBeNull();
  expect(row.lastErrorCode).toBe(
    code === "OUTCOME_UNKNOWN"
      ? null
      : code === "AUTHENTICATION" && !submitted
        ? "TOKEN_UNAVAILABLE"
        : code,
  );
  expect(schedule).toHaveBeenCalledTimes(status === "PENDING" ? 1 : 0);
  if (status === "PENDING") {
    expect(row.stoppedAt).toBeNull();
    expect(Date.parse(row.nextAttemptAt)).toBeGreaterThanOrEqual(before + delay);
    expect(Date.parse(schedule.mock.calls[0]![1])).toBe(Date.parse(row.nextAttemptAt));
  } else expect(row.stoppedAt).not.toBeNull();
});

test.each(["write", "ack", "persistent"] as const)(
  "접수 후 저장 실패는 결과만 재시도한다 (%s)",
  async (failure) => {
    const { rows } = await fixture();
    const sender = vi.fn();
    const original = deliveryRepository.finishNotificationDelivery;
    const write = vi.spyOn(deliveryRepository, "finishNotificationDelivery");
    const error = new Error("result write failed");
    if (failure === "persistent") write.mockRejectedValue(error);
    else
      write.mockImplementationOnce(async (...args) => {
        if (failure === "ack") await original(...args);
        throw error;
      });
    try {
      const run = deliver(rows[0]!.id, afterSubmission(sender));
      if (failure === "persistent") await expect(run).rejects.toBe(error);
      else await run;
      expect(write).toHaveBeenCalledTimes(2);
      expect(write.mock.calls[0]![4]).toEqual(write.mock.calls[1]![4]);
    } finally {
      write.mockRestore();
    }
    await deliver(rows[0]!.id, afterSubmission(sender));
    expect(sender).toHaveBeenCalledTimes(1);
    expect(await readDelivery(rows[0]!.id)).toMatchObject(
      failure === "persistent"
        ? { status: "OUTCOME_UNKNOWN", stoppedAt: expect.any(String), acceptedAt: null }
        : { status: "ACCEPTED", stoppedAt: null, acceptedAt: expect.any(String) },
    );
  },
);

describe("pg-boss 워커와 구 발송기 인계", () => {
  const boss = createConsoleJobClient(url.toString(), { supervise: false });
  const report = vi.fn();
  const sender = vi.fn();
  const send = afterSubmission(sender);
  const delivery = schema.notificationDelivery;
  const live = (id: string) => client`
    select id, state, (extract(epoch from start_after) * 1000)::float8 as start_ms, retry_limit, output from pgboss.job_common
    where name = ${pushQueue} and data->>'deliveryId' = ${id} and state in ('created','retry','active')`;
  async function change(id: string, patch: Partial<typeof delivery.$inferInsert>) {
    await db.update(delivery).set(patch).where(eq(delivery.id, id));
  }
  beforeAll(async () => {
    boss.on("error", () => report("QUEUE"));
    await boss.start();
  });
  beforeEach(() => {
    vi.stubEnv("CONSOLE_PUSH_ENABLED", "true");
    vi.stubEnv("OIOI_EPHEMERAL_BUILD", undefined);
    sender.mockReset();
    report.mockClear();
  });
  afterEach(async () => {
    await stopPushWorker();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });
  afterAll(async () => {
    await boss.stop();
  });

  test("동시 인계와 반복 기동은 유효 대기만 등록하고 기존 시각과 제출 불명 증거를 보존한다", async () => {
    const { rows } = await fixture(10);
    const ids = rows.map((r) => r.id);
    const later = new Date(Date.now() + 600_000).toISOString();
    await change(ids[1]!, { lastErrorCode: "QUOTA", nextAttemptAt: later });
    await boss.send(pushQueue, { deliveryId: ids[1] }, { id: ids[1]! });
    await change(ids[2]!, { leaseToken: createEntityId(), leaseUntil: future() });
    await change(ids[3]!, { leaseToken: createEntityId(), leaseUntil: "2000-01-01T00:00:00Z" });
    await change(ids[4]!, { lastErrorCode: "NETWORK" });
    await change(ids[5]!, { lastErrorCode: "AUTHENTICATION" });
    await change(ids[6]!, { expiresAt: "2000-01-01T00:00:00Z" });
    await change(ids[7]!, { status: "OUTCOME_UNKNOWN" });
    await change(ids[8]!, { status: "ACCEPTED", acceptedAt: new Date().toISOString() });
    await change(ids[9]!, { lastErrorCode: "TOKEN_UNAVAILABLE", nextAttemptAt: later });
    await boss.send(pushQueue, { deliveryId: ids[9] }, { id: ids[9]!, retryLimit: 3 });
    await Promise.all([reconcilePushDeliveries(boss), reconcilePushDeliveries(boss)]);
    expect(await live(ids[0]!)).toHaveLength(1);
    expect(await live(ids[1]!)).toMatchObject([
      { id: ids[1], start_ms: Date.parse(later), retry_limit: 3 },
    ]);
    expect(await live(ids[9]!)).toMatchObject([{ id: ids[9], start_ms: Date.parse(later) }]);
    for (const id of ids.slice(2, 9)) expect(await live(id)).toHaveLength(0);
    for (const id of ids.slice(2, 6))
      expect((await readDelivery(id)).status).toBe("OUTCOME_UNKNOWN");
    expect((await readDelivery(ids[6]!)).status).toBe("DISCARDED");
    expect((await readDelivery(ids[7]!)).stoppedAt).toBeNull();
    expect((await readDelivery(ids[8]!)).status).toBe("ACCEPTED");
    await Promise.all([startPushWorker(send, report, null), startPushWorker(send, report, null)]);
    await expect.poll(async () => (await readDelivery(ids[0]!)).status).toBe("ACCEPTED");
    await stopPushWorker();
    vi.stubEnv("CONSOLE_PUSH_ENABLED", "false");
    await startPushWorker(send, report, null);
    expect(await live(ids[1]!)).toHaveLength(1);
    vi.stubEnv("CONSOLE_PUSH_ENABLED", "true");
    await startPushWorker(send, report, null);
    expect(await live(ids[1]!)).toHaveLength(1);
    expect(sender).toHaveBeenCalledOnce();
    expect(report).not.toHaveBeenCalled();
  });

  test("차단된 작업은 인계로 인정하거나 새 예약으로 우회하지 않는다", async () => {
    const { rows } = await fixture();
    const id = rows[0]!.id;
    await db.transaction((tx) => enqueuePushDeliveries(tx, [{ deliveryId: id }]));
    await client`update pgboss.job_common set blocked = true where name = ${pushQueue} and id = ${id}`;
    await expect(reconcilePushDeliveries(boss)).rejects.toThrow("Blocked");
    expect(await live(id)).toMatchObject([{ id, state: "created" }]);
    expect((await readDelivery(id)).status).toBe("PENDING");
  });

  test("허용하지 않은 입력은 조회나 재시도 없이 고정 코드로만 종료한다", async () => {
    const { rows } = await fixture();
    const deliveryId = rows[0]!.id;
    await change(deliveryId, { nextAttemptAt: new Date(Date.now() + 60_000).toISOString() });
    const id = await boss.send(pushQueue, { deliveryId, extra: "unexpected" }, { retryLimit: 3 });
    if (!id) throw new Error("Expected a synthetic job");
    const read = vi.spyOn(deliveryRepository, "findPendingDelivery");
    await startPushWorker(send, report, null);
    await expect.poll(async () => (await boss.getJobById(pushQueue, id))?.state).toBe("failed");
    expect((await boss.getJobById(pushQueue, id))?.output).toEqual({ code: "INVALID_INPUT" });
    expect(read).not.toHaveBeenCalled();
    expect(sender).not.toHaveBeenCalled();
    expect(report.mock.calls).toEqual([["QUEUE"]]);
  });

  test("접수 기록이 계속 실패한 뒤 큐가 다시 실행돼도 같은 기기에는 재제출하지 않는다", async () => {
    const { rows } = await fixture();
    const id = rows[0]!.id;
    await db.transaction((tx) => enqueuePushDeliveries(tx, [{ deliveryId: id }]));
    const write = vi
      .spyOn(deliveryRepository, "finishNotificationDelivery")
      .mockRejectedValue(new Error("private-result"));
    await startPushWorker(send, report, null);
    await expect.poll(async () => (await boss.getJobById(pushQueue, id))?.state).toBe("retry");
    await stopPushWorker();
    expect(write).toHaveBeenCalledTimes(2);
    write.mockRestore();
    expect((await boss.getJobById(pushQueue, id))?.output).toEqual({ code: "PROCESSING_FAILED" });
    await boss.update(pushQueue, undefined, { id, startAfter: new Date(Date.now() - 1000) });
    await startPushWorker(send, report, null);
    await expect.poll(async () => (await boss.getJobById(pushQueue, id))?.state).toBe("completed");
    expect(await readDelivery(id)).toMatchObject({
      status: "OUTCOME_UNKNOWN",
      attemptCount: 1,
      acceptedAt: null,
    });
    expect(sender).toHaveBeenCalledOnce();
    expect(report.mock.calls).toEqual([["QUEUE"]]);
  });

  test("누락·중복이 남으면 인계 전체를 롤백하고 워커를 시작하지 않는다", async () => {
    const { rows } = await fixture(3);
    const id = rows[0]!.id;
    await change(rows[2]!.id, { lastErrorCode: "NETWORK" });
    vi.spyOn(boss, "send").mockResolvedValueOnce(createEntityId());
    await expect(reconcilePushDeliveries(boss)).rejects.toThrow("Incomplete");
    expect(await live(id)).toHaveLength(0);
    expect((await readDelivery(rows[2]!.id)).status).toBe("PENDING");
    await boss.send(pushQueue, { deliveryId: id });
    await boss.send(pushQueue, { deliveryId: id });
    await expect(startPushWorker(send, report, null)).rejects.toThrow("startup failed");
    expect(sender).not.toHaveBeenCalled();
    expect((await readDelivery(rows[2]!.id)).status).toBe("PENDING");
  });

  test("명시적 거절은 다음 예약 하나와 함께 저장하고 재시작해도 일찍 발송하지 않는다", async () => {
    const { rows } = await fixture();
    const id = rows[0]!.id;
    await db.transaction((tx) => enqueuePushDeliveries(tx, [{ deliveryId: id }]));
    sender.mockRejectedValueOnce(new PushDeliveryError("QUOTA", 60_000));
    await startPushWorker(send, report, null);
    await expect.poll(async () => (await boss.getJobById(pushQueue, id))?.state).toBe("completed");
    await stopPushWorker();
    const row = await readDelivery(id);
    expect(row).toMatchObject({ status: "PENDING", attemptCount: 1, lastErrorCode: "QUOTA" });
    expect(await live(id)).toMatchObject([
      { state: "created", start_ms: Date.parse(row.nextAttemptAt) },
    ]);
    await startPushWorker(send, report, null);
    expect(await live(id)).toHaveLength(1);
    expect(sender).toHaveBeenCalledOnce();
    expect(report.mock.calls).toEqual([["QUOTA"]]);
  });

  test("제출 전 장애는 고정 코드로 재시도하고 수신 자격 회수 뒤에는 보내지 않는다", async () => {
    const { rows } = await fixture();
    const id = rows[0]!.id;
    await db.transaction((tx) => enqueuePushDeliveries(tx, [{ deliveryId: id }]));
    const failure = vi.fn().mockRejectedValue(new Error("private@example.test"));
    await startPushWorker(failure, report, null);
    await expect.poll(async () => (await boss.getJobById(pushQueue, id))?.state).toBe("retry");
    await stopPushWorker();
    expect((await boss.getJobById(pushQueue, id))?.output).toEqual({ code: "PROCESSING_FAILED" });
    expect(await readDelivery(id)).toMatchObject({ status: "PENDING", attemptCount: 0 });
    await db
      .update(schema.pushInstallation)
      .set({ bindingVersion: 2 })
      .where(eq(schema.pushInstallation.id, rows[0]!.installationId));
    await boss.update(pushQueue, undefined, { id, startAfter: new Date(Date.now() - 1000) });
    await startPushWorker(send, report, null);
    await expect.poll(async () => (await readDelivery(id)).status).toBe("DISCARDED");
    expect(sender).not.toHaveBeenCalled();
  });

  test("두 소비자 중 하나만 획득하고 중단된 작업은 pg-boss가 회수한다", async () => {
    const { rows } = await fixture();
    const id = rows[0]!.id;
    await db.transaction((tx) => enqueuePushDeliveries(tx, [{ deliveryId: id }]));
    const fetched = (await Promise.all([boss.fetch(pushQueue), boss.fetch(pushQueue)])).flat();
    expect(fetched.map((j) => j.id)).toEqual([id]);
    await reconcilePushDeliveries(boss);
    expect(await live(id)).toHaveLength(1);
    // 합성 작업만 시간 초과로 만들고, 직전 감시 주기를 기다리지 않는다.
    await client`update pgboss.job_common set started_on = now() - interval '2 minutes' where name = ${pushQueue} and id = ${id}`;
    await client`update pgboss.queue set monitor_claim_on = now() - interval '2 minutes' where name = ${pushQueue}`;
    await boss.supervise();
    expect(await live(id)).toMatchObject([{ state: "retry" }]);
    await boss.update(pushQueue, undefined, { id, startAfter: new Date(Date.now() - 1000) });
    await startPushWorker(send, report, null);
    await expect.poll(async () => (await readDelivery(id)).status).toBe("ACCEPTED");
    expect(sender).toHaveBeenCalledOnce();
  });
});
