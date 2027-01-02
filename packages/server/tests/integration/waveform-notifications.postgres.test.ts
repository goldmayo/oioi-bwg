import { resolveOperatorSongs } from "../../src/services/operator-song-service";
import { readFileSync } from "node:fs";
import { SYSTEM_ROLE } from "@oioi-bwg/contracts/authorization";
import { auditQuerySchema } from "@oioi-bwg/contracts/console-audit";
import { waveformDataSchema, type WaveformTerminal } from "@oioi-bwg/contracts/waveform";
import { drizzle } from "drizzle-orm/postgres-js";
import { and, eq, inArray, sql } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { auditAction } from "../../src/audit/console-actions";
import { buildAbility } from "../../src/auth/ability";
import { buildSuperAdminAbility, createOperatorContext } from "../../src/auth/console-ability";
import { createEntityId } from "../../src/db/entity-id";
import * as schema from "../../src/db/schema";
import * as consoleJobs from "../../src/jobs/console";
import {
  setPushQueueErrorReporter,
  startPushWorker,
  stopPushProducer,
  stopPushWorker,
} from "../../src/jobs/push";
import * as audit from "../../src/repositories/console-audit-repository";
import * as notificationRepository from "../../src/repositories/notification-repository";
import { listConsoleAudit } from "../../src/services/console-audit-query";
import * as notifications from "../../src/services/notification-service";
import { deliverNotification } from "../../src/services/notification-delivery-service";
import { deleteSong } from "../../src/services/song-service";
import {
  completeWaveformJob as completeForOrganization,
  getSongWaveform,
  importSongWaveform,
  getWaveformJob,
  getRunnerWaveformJob,
  requestWaveformJob as requestApprovedWaveformJob,
  recordWaveformEnqueued,
  startWaveformJob,
} from "../../src/services/waveform-service";
vi.mock("../../src/db", () => ({ getDatabase: () => db }));
const { pushJobSchema, pushQueue } = consoleJobs;
const url = new URL(process.env.DATABASE_URL ?? "http://invalid");
if (
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  !/^\/oioi_m7_test_[a-z0-9_]+$/.test(url.pathname)
)
  throw new Error("Isolated local waveform database required");
const client = postgres(url.toString(), { max: 6 });
const db = drizzle(client, { schema });
const accounts = [createEntityId(), createEntityId()];
const multiDevice = createEntityId();
const noDevice = createEntityId();
const organizationId = createEntityId();
const firstSuper = createEntityId();
const delegated = createEntityId();
const members = [firstSuper, delegated];
const allAccounts = [...accounts, multiDevice, noDevice, ...members];
const auth = schema.consoleAuthSchema;
const superContext = {
  user: { id: firstSuper },
  organizationId,
  ability: buildSuperAdminAbility(),
};
const completeWaveformJob = (input: WaveformTerminal) => completeForOrganization(input, null);
const albumId = createEntityId();
const ctx = (id = accounts[0]!, role: "ADMIN" | "USER" = "ADMIN") => ({
  user: { id },
  organizationId: null,
  ability: buildAbility({ accountId: id, role }),
});
const videoId = "abcdefghijk";
const requestWaveformJob = (context: ReturnType<typeof ctx>, songId: string) =>
  requestApprovedWaveformJob(context, songId, [videoId]);
const result = {
  durationMs: 40,
  bucketSizeMs: 20,
  peaks: {
    version: 1 as const,
    sample_rate: 24000,
    samples_per_pixel: 480,
    bits: 8 as const,
    length: 2,
    data: [-20, 20, -10, 10],
  },
  source: { type: "youtube" as const, id: videoId },
  generationVersion: 1 as const,
};
beforeAll(async () => {
  await db
    .insert(schema.account)
    .values(allAccounts.map((id) => ({ id, role: "ADMIN" as const, status: "ACTIVE" as const })));
  await db.insert(schema.adminMfa).values(
    allAccounts.map((accountId) => ({
      accountId,
      encryptedSecret: "fixture",
      enabledAt: new Date().toISOString(),
      lastUsedStep: 1,
      version: 1,
    })),
  );
  await db
    .insert(auth.organization)
    .values({ id: organizationId, name: "fixture", slug: organizationId });
  await db.insert(auth.user).values(
    members.map((id) => ({
      id,
      name: "fixture",
      email: id + "@example.invalid",
      emailVerified: true,
      twoFactorEnabled: true,
    })),
  );
  await db.insert(auth.twoFactor).values(
    members.map((userId) => ({
      userId,
      secret: "fixture",
      backupCodes: "[]",
      verified: true,
    })),
  );
  await db.insert(auth.member).values([
    { organizationId, userId: firstSuper, role: SYSTEM_ROLE.SUPER_ADMIN },
    { organizationId, userId: delegated, role: "editor" },
  ]);
  await db.insert(schema.consoleAdminRegistration).values([
    { organizationId, accountId: firstSuper },
    { organizationId, accountId: delegated, invitationId: createEntityId() },
  ]);
  await db.insert(schema.album).values({
    id: albumId,
    name: "waveform fixture",
    slug: `waveform-${albumId}`,
    imgUrl: "https://example.test/album.png",
    color: "#000000",
  });
  const installation = (accountId: string) => ({
    fid: `c${createEntityId().replaceAll("-", "")}`,
    accountId,
    mfaVersion: 1,
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
  });
  await db
    .insert(schema.pushInstallation)
    .values([
      ...accounts.map(installation),
      ...members.map(installation),
      installation(multiDevice),
      installation(multiDevice),
      { ...installation(noDevice), enabled: false },
      { ...installation(noDevice), expiresAt: new Date(Date.now() - 3600000).toISOString() },
    ]);
});
beforeEach(() => {
  vi.stubEnv("CONSOLE_PUSH_ENABLED", "true");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
afterAll(async () => {
  await stopPushProducer();
  const ids = (
    await db
      .select({ id: schema.notification.id })
      .from(schema.notification)
      .where(inArray(schema.notification.recipientAccountId, allAccounts))
  ).map((r) => r.id);
  if (ids.length) {
    await client`delete from pgboss.job_common where name = ${pushQueue} and id in
      (select id from notification_delivery where notification_id = any(${ids}::uuid[]))`;
    await db
      .delete(schema.notificationDelivery)
      .where(inArray(schema.notificationDelivery.notificationId, ids));
  }
  await db
    .delete(schema.notification)
    .where(inArray(schema.notification.recipientAccountId, allAccounts));
  await db
    .delete(schema.pushInstallation)
    .where(inArray(schema.pushInstallation.accountId, allAccounts));
  await db.delete(schema.song).where(eq(schema.song.albumId, albumId));
  await db.delete(schema.album).where(eq(schema.album.id, albumId));
  // 최초 등록 원장은 추가만 허용한다. 합성 등록 기록은 격리된 테스트 DB와 함께 폐기한다.
  await db.delete(auth.organization).where(eq(auth.organization.id, organizationId));
  await db.delete(auth.user).where(inArray(auth.user.id, members));
  await db.delete(schema.adminMfa).where(inArray(schema.adminMfa.accountId, allAccounts));
  await db.delete(schema.account).where(inArray(schema.account.id, allAccounts));
  await client.end();
});
async function song(youtubeId = videoId, title = "waveform fixture") {
  const [row] = await db
    .insert(schema.song)
    .values({
      albumId,
      title,
      slug: `waveform-${createEntityId()}`,
      youtubeId,
    })
    .returning();
  return row!;
}
async function events(jobId: string) {
  return db.select().from(schema.notification).where(eq(schema.notification.resourceId, jobId));
}
async function expectPushJobs(jobId: string, count: number, enabled = true) {
  const deliveries = await client<{ id: string; status: string }[]>`
    select d.id, d.status from notification_delivery d
    join notification n on n.id = d.notification_id where n.resource_id = ${jobId}
    order by d.id`;
  expect(deliveries).toHaveLength(count);
  expect(deliveries.every((d) => d.status === "PENDING")).toBe(true);
  const jobs = await client`
    select id, data, output, state from pgboss.job_common
    where name = ${pushQueue} and id = any(${deliveries.map((d) => d.id)}::uuid[]) order by id`;
  expect(jobs).toEqual(
    enabled
      ? deliveries.map(({ id }) => ({
          id,
          data: { deliveryId: id },
          output: null,
          state: "created",
        }))
      : [],
  );
}
async function jobCount() {
  const [row] = await client<
    { count: number }[]
  >`select count(*)::int as count from pgboss.job_common where name = ${pushQueue}`;
  return row!.count;
}
async function registrations(jobId: string) {
  const e = schema.consoleAuditEvent;
  return db
    .select({
      organizationId: e.organizationId,
      channel: e.channel,
      actorId: e.actorId,
      details: e.details,
    })
    .from(e)
    .where(
      and(eq(e.action, auditAction.waveformRegistered), sql`${e.details}->>'jobId' = ${jobId}`),
    );
}
async function saved(songId: string) {
  return db.select().from(schema.waveform).where(eq(schema.waveform.songId, songId));
}
async function start(id: string) {
  const current = await getRunnerWaveformJob(id);
  const ack = await startWaveformJob({
    jobId: id,
    songId: current.songId,
    videoId: current.videoId,
    expectedAttemptId: current.attemptId,
  });
  expect(ack.started).toBe(true);
  return ack.attemptId!;
}
test("파형 한 건의 두 기기 중 접수된 건만 감사에 남고 응답 유실 뒤 재기동해도 다시 제출하지 않는다", async () => {
  vi.stubEnv("OIOI_EPHEMERAL_BUILD", undefined);
  const track = await song();
  const submitted: string[] = [];
  const report = vi.fn();
  try {
    const job = await importSongWaveform(ctx(multiDevice), track.id, result);
    await expectPushJobs(job.id, 2);
    const [notice] = await events(job.id);
    const deliveries = () =>
      db
        .select()
        .from(schema.notificationDelivery)
        .where(eq(schema.notificationDelivery.notificationId, notice!.id))
        .orderBy(schema.notificationDelivery.id);
    const rows = await deliveries();
    const ids = rows.map(({ id }) => id);
    const jobs = () => client`
      select data, state, output from pgboss.job_common
      where name = ${pushQueue} and data->>'deliveryId' = any(${ids}::text[]) order by id`;
    const startWorker = () =>
      startPushWorker(
        async (target, begin) => {
          if (!(await begin())) return;
          submitted.push(target.installationId);
          if (target.installationId === rows[1]!.installationId)
            throw new Error("private-response");
        },
        report,
        null,
      );
    await startWorker();
    const completed = ids.map((deliveryId) => ({
      data: { deliveryId },
      state: "completed",
      output: null,
    }));
    await expect.poll(jobs, { timeout: 8000 }).toEqual(completed);
    await stopPushWorker();
    await startWorker();
    expect((await importSongWaveform(ctx(multiDevice), track.id, result)).id).toBe(job.id);
    await stopPushWorker();
    expect(await jobs()).toEqual(completed);
    expect(submitted.sort()).toEqual(rows.map((row) => row.installationId).sort());
    expect(report.mock.calls).toEqual([["OUTCOME_UNKNOWN"]]);
    expect(await deliveries()).toMatchObject([
      { status: "ACCEPTED", attemptCount: 1, acceptedAt: expect.any(String) },
      { status: "OUTCOME_UNKNOWN", attemptCount: 1, acceptedAt: null },
    ]);
    expect(await events(job.id)).toMatchObject([{ id: notice!.id, readAt: null }]);
    expect(await registrations(job.id)).toHaveLength(1);
    expect(await getSongWaveform(superContext, track.id)).toEqual(result);
    const { items } = await listConsoleAudit(superContext, { scope: "operator" }, "direct");
    expect(
      items.filter((item) => item.action === "notification.delivery" && item.target.id === job.id),
    ).toMatchObject([{ id: ids[0], outcome: "submitted" }]);
  } finally {
    await stopPushWorker();
  }
}, 20000);

test("푸시 비활성과 만료·해제 기기만 있는 경우 큐 연결 없이 업무를 완료한다", async () => {
  await stopPushProducer();
  vi.stubEnv("DATABASE_URL", undefined);
  const before = await jobCount();
  const empty = await importSongWaveform(ctx(noDevice), (await song()).id, result);
  expect(await events(empty.id)).toHaveLength(1);
  await expectPushJobs(empty.id, 0);
  vi.stubEnv("CONSOLE_PUSH_ENABLED", "false");
  const disabled = await importSongWaveform(ctx(multiDevice), (await song()).id, result);
  expect(await events(disabled.id)).toHaveLength(1);
  await expectPushJobs(disabled.id, 2, false);
  expect(await jobCount()).toBe(before);
});
test("큐 초기화 실패는 함께 롤백하며 설정 복구 후 기기별로 한 번씩 등록한다", async () => {
  await stopPushProducer();
  const before = await jobCount();
  const track = await song();
  const { job } = await requestWaveformJob(ctx(multiDevice), track.id);
  const boss = consoleJobs.createConsoleJobClient(url.toString(), { supervise: false });
  const stop = vi.spyOn(boss, "stop");
  vi.spyOn(consoleJobs, "createConsoleJobClient").mockReturnValueOnce(boss);
  vi.spyOn(boss, "getQueue").mockResolvedValueOnce(null);
  await expect(importSongWaveform(ctx(multiDevice), track.id, result)).rejects.toThrow(
    "Failed to enqueue",
  );
  expect(stop).toHaveBeenCalledTimes(1);
  expect(await getRunnerWaveformJob(job.id)).toMatchObject({ status: "QUEUED" });
  expect(await events(job.id)).toEqual([]);
  expect(await registrations(job.id)).toEqual([]);
  expect(await saved(track.id)).toEqual([]);
  await importSongWaveform(ctx(multiDevice), track.id, result);
  await importSongWaveform(ctx(multiDevice), track.id, result);
  expect(await events(job.id)).toHaveLength(1);
  await expectPushJobs(job.id, 2);
  expect(await jobCount()).toBe(before + 2);
});
test.each(["일부 충돌", "전체 충돌"])(
  "두 번째 요청자 작업의 %s 시 앞선 작업·발송·감사·파형도 롤백한다",
  async (collision) => {
    const track = await song();
    const { job } = await requestWaveformJob(ctx(), track.id);
    await requestWaveformJob(ctx(accounts[1]), track.id);
    const attemptId = await start(job.id);
    const before = await jobCount();
    const insert = notificationRepository.insertNotificationDeliveries;
    let first: Awaited<ReturnType<typeof insert>>;
    const spy = vi
      .spyOn(notificationRepository, "insertNotificationDeliveries")
      .mockImplementationOnce(async (tx, row) => {
        first = await insert(tx, row);
        return first;
      })
      .mockImplementationOnce(async (tx, row) => {
        const rows = await insert(tx, row);
        // 배치 내부의 중복은 pg-boss가 먼저 거절하므로 앞선 배치와 충돌시킨다.
        return collision === "일부 충돌" ? [...rows, ...first] : first;
      });
    const input = { jobId: job.id, attemptId, status: "SUCCEEDED" as const, result };
    await expect(completeWaveformJob(input)).rejects.toThrow("Failed to enqueue");
    expect(spy).toHaveBeenCalledTimes(2);
    expect(await jobCount()).toBe(before);
    expect(await events(job.id)).toEqual([]);
    expect(await saved(track.id)).toEqual([]);
    expect(await registrations(job.id)).toEqual([]);
    expect(await getRunnerWaveformJob(job.id)).toMatchObject({ status: "RUNNING", attemptId });
    await completeWaveformJob(input);
    await expectPushJobs(job.id, 2);
  },
);
test("작업 입력·등록 예외·비동기 오류에 원문이나 접속 정보를 전달하지 않는다", async () => {
  await stopPushProducer();
  const raw = "private@example.test https://example.test/private?token=private-message";
  const data = { deliveryId: createEntityId() };
  expect(pushJobSchema.safeParse({ ...data, raw }).success).toBe(false);
  expect(pushJobSchema.safeParse({ deliveryId: raw }).success).toBe(false);
  const report = vi.fn();
  setPushQueueErrorReporter(report);
  const boss = consoleJobs.createConsoleJobClient(url.toString(), { supervise: false });
  vi.spyOn(consoleJobs, "createConsoleJobClient").mockReturnValueOnce(boss);
  vi.spyOn(boss, "insert").mockRejectedValueOnce(new Error(raw));
  const before = await jobCount();
  const track = await song();
  const failed = importSongWaveform(ctx(), track.id, result);
  await expect(failed).rejects.toMatchObject({
    message: "Failed to enqueue Console push deliveries",
  });
  await expect(failed).rejects.not.toHaveProperty("cause");
  boss.emit("error", new Error(raw));
  expect(report.mock.calls).toEqual([[]]);
  expect(await jobCount()).toBe(before);
  expect(await saved(track.id)).toEqual([]);
});
test("동시·중복 요청은 활성 Job 하나를 공유하며 요청자별 알림과 기기 발송을 한 번 저장한다", async () => {
  const track = await song();
  const requests = await Promise.all(
    Array.from({ length: 8 }, (_, i) => requestWaveformJob(ctx(accounts[i % 2]), track.id)),
  );
  const id = requests[0]!.job.id;
  expect(new Set(requests.map((r) => r.job.id)).size).toBe(1);
  expect(requests.filter((r) => r.created)).toHaveLength(1);
  const attemptId = await start(id);
  expect(attemptId).toBeTruthy();
  expect(await registrations(id)).toEqual([]);
  expect(await getRunnerWaveformJob(id)).toEqual({
    id,
    songId: track.id,
    videoId,
    status: "RUNNING",
    attemptId,
    enqueuedAt: null,
  });
  const input = { jobId: id, attemptId: attemptId!, status: "SUCCEEDED" as const, result };
  const completions = await Promise.all([completeWaveformJob(input), completeWaveformJob(input)]);
  expect(completions.filter((r) => r.applied)).toHaveLength(1);
  expect(completions).toEqual(
    expect.arrayContaining([
      { jobId: id, status: "SUCCEEDED", attemptId, applied: true },
      { jobId: id, status: "SUCCEEDED", attemptId, applied: false },
    ]),
  );
  expect(
    await recordWaveformEnqueued({
      jobId: id,
      songId: track.id,
      videoId,
      enqueuedAt: "2026-10-28T00:00:00Z",
    }),
  ).toMatchObject({ status: "SUCCEEDED", attemptId });
  const notices = await events(id);
  expect(notices).toHaveLength(2);
  expect(new Set(notices.map((r) => r.recipientAccountId))).toEqual(new Set(accounts));
  expect(notices.every((r) => r.readAt === null)).toBe(true);
  await expectPushJobs(id, 2);
  expect(await saved(track.id)).toHaveLength(1);
  expect(await getWaveformJob(ctx(), id)).toMatchObject({
    status: "SUCCEEDED",
    editorHref: `/admin/edit/${track.slug}`,
  });
  expect(await registrations(id)).toEqual([
    {
      organizationId: null,
      channel: "worker",
      actorId: null,
      details: { jobId: id, replaced: false },
    },
  ]);
  const next = await requestWaveformJob(ctx(), track.id);
  expect(next.created).toBe(true);
  expect(next.job.id).not.toBe(id);
});
test("이전 attempt·terminal 재전달은 무시하고 재생성 실패는 직전 정상 JSON을 보존한다", async () => {
  const track = await song();
  const { job } = await requestWaveformJob(ctx(), track.id);
  const old = await start(job.id);
  const current = await start(job.id);
  expect(
    await completeWaveformJob({ jobId: job.id, attemptId: old!, status: "SUCCEEDED", result }),
  ).toEqual({ jobId: job.id, status: "RUNNING", attemptId: current, applied: false });
  expect(await events(job.id)).toHaveLength(0);
  await completeWaveformJob({ jobId: job.id, attemptId: current!, status: "SUCCEEDED", result });
  const next = await requestWaveformJob(ctx(), track.id);
  const attemptId = await start(next.job.id);
  await completeWaveformJob({ jobId: next.job.id, attemptId, status: "FAILED", errorCode: "DLQ" });
  expect((await saved(track.id))[0]!.data).toEqual(result);
  expect(await events(next.job.id)).toMatchObject([{ type: "WAVEFORM_FAILED" }]);
  expect(await registrations(next.job.id)).toEqual([]);
  expect(
    await completeWaveformJob({
      jobId: next.job.id,
      attemptId: attemptId!,
      status: "SUCCEEDED",
      result,
    }),
  ).toEqual({ jobId: next.job.id, status: "FAILED", attemptId, applied: false });
});
test("참조 영상이 바뀐 성공 결과는 저장하지 않고 최종 실패로 알린다", async () => {
  const track = await song();
  const { job } = await requestWaveformJob(ctx(), track.id);
  const attemptId = await start(job.id);
  await db
    .update(schema.song)
    .set({ youtubeId: "lmnopqrstuv" })
    .where(eq(schema.song.id, track.id));
  await completeWaveformJob({ jobId: job.id, attemptId: attemptId!, status: "SUCCEEDED", result });
  expect(await saved(track.id)).toHaveLength(0);
  expect(await getWaveformJob(ctx(), job.id)).toMatchObject({
    status: "FAILED",
    errorCode: "SOURCE_CHANGED",
  });
  expect(await events(job.id)).toMatchObject([{ type: "WAVEFORM_FAILED" }]);
  await expectPushJobs(job.id, 1);
  expect(await registrations(job.id)).toEqual([]);
});
test("알림 저장 실패는 JSON·terminal·모든 알림을 함께 rollback한다", async () => {
  const track = await song();
  const { job } = await requestWaveformJob(ctx(), track.id);
  const attemptId = await start(job.id);
  await requestWaveformJob(ctx(accounts[1]), track.id);
  const original = notifications.recordWaveformNotification;
  const spy = vi
    .spyOn(notifications, "recordWaveformNotification")
    .mockImplementationOnce(original)
    .mockRejectedValueOnce(new Error("injected notification failure"));
  try {
    await expect(
      completeWaveformJob({ jobId: job.id, attemptId: attemptId!, status: "SUCCEEDED", result }),
    ).rejects.toThrow("injected");
  } finally {
    spy.mockRestore();
  }
  expect(await saved(track.id)).toHaveLength(0);
  expect(await events(job.id)).toHaveLength(0);
  expect(await getWaveformJob(ctx(), job.id)).toMatchObject({ status: "RUNNING" });
  expect(await registrations(job.id)).toEqual([]);
  await completeWaveformJob({ jobId: job.id, attemptId: attemptId!, status: "SUCCEEDED", result });
  expect(await events(job.id)).toHaveLength(2);
});
test("생성·상태 조회는 관리자만 허용하고 enqueue 확정 실패도 요청자에게 알린다", async () => {
  const track = await song();
  await expect(requestWaveformJob(ctx(accounts[0], "USER"), track.id)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  const { job } = await requestWaveformJob(ctx(), track.id);
  await expect(getWaveformJob(ctx(accounts[0], "USER"), job.id)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  await completeWaveformJob({
    jobId: job.id,
    attemptId: null,
    status: "FAILED",
    errorCode: "ENQUEUE_FAILED",
  });
  expect(await events(job.id)).toMatchObject([{ type: "WAVEFORM_FAILED" }]);
});

test("전달 성공의 첫 확인은 중복·지연 기록에도 보존하고 terminal을 역전하지 않는다", async () => {
  const track = await song();
  const { job } = await requestWaveformJob(ctx(), track.id);
  const input = { jobId: job.id, songId: track.id, videoId, enqueuedAt: "2026-10-28T00:00:00Z" };
  await recordWaveformEnqueued(input);
  const ack = await startWaveformJob({ ...input, expectedAttemptId: null });
  const copies = await Promise.all(
    Array.from({ length: 4 }, () =>
      recordWaveformEnqueued({ ...input, enqueuedAt: "2026-10-28T00:00:01Z" }),
    ),
  );
  expect(
    copies.every(
      (r) =>
        r.enqueuedAt === "2026-10-28T00:00:00.000Z" &&
        r.attemptId === ack.attemptId &&
        r.status === "RUNNING",
    ),
  ).toBe(true);
  await completeWaveformJob({
    jobId: job.id,
    attemptId: ack.attemptId,
    status: "FAILED",
    errorCode: "DLQ",
  });
  expect(await recordWaveformEnqueued(input)).toMatchObject({
    status: "FAILED",
    attemptId: ack.attemptId,
  });
  expect(await startWaveformJob({ ...input, expectedAttemptId: ack.attemptId })).toMatchObject({
    status: "FAILED",
    started: false,
  });
  expect(await events(job.id)).toHaveLength(1);
});
test("source 승인 목록은 현재 Song 잠금 안에서 검사하며 거절에는 Job이 생기지 않는다", async () => {
  const track = await song();
  for (const approved of [[], ["lmnopqrstuv"]])
    await expect(requestApprovedWaveformJob(ctx(), track.id, approved)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  expect(
    await db.select().from(schema.waveformJob).where(eq(schema.waveformJob.songId, track.id)),
  ).toHaveLength(0);
  const { job } = await requestWaveformJob(ctx(), track.id);
  await db
    .update(schema.song)
    .set({ youtubeId: "lmnopqrstuv" })
    .where(eq(schema.song.id, track.id));
  await expect(requestWaveformJob(ctx(), track.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(await getRunnerWaveformJob(job.id)).toMatchObject({ status: "QUEUED" });
});
test("확정 미전달의 동시 terminal은 한 번만 반영하고 요청자 알림을 원자적으로 만든다", async () => {
  const track = await song();
  const { job } = await requestWaveformJob(ctx(), track.id);
  await requestWaveformJob(ctx(accounts[1]), track.id);
  const input = {
    jobId: job.id,
    attemptId: null,
    status: "FAILED" as const,
    errorCode: "ENQUEUE_FAILED" as const,
  };
  const copies = await Promise.all(Array.from({ length: 4 }, () => completeWaveformJob(input)));
  expect(copies.filter((r) => r.applied)).toHaveLength(1);
  expect(await events(job.id)).toHaveLength(2);
  await expectPushJobs(job.id, 2);
});
test("확정 실패의 늦은 반영은 이미 전달 확인되거나 실행된 Job을 뒤집지 않는다", async () => {
  for (const state of ["enqueued", "running"] as const) {
    const track = await song();
    const { job } = await requestWaveformJob(ctx(), track.id);
    if (state === "enqueued")
      await recordWaveformEnqueued({
        jobId: job.id,
        songId: track.id,
        videoId,
        enqueuedAt: "2026-10-29T00:00:00Z",
      });
    else await start(job.id);
    expect(
      await completeWaveformJob({
        jobId: job.id,
        attemptId: null,
        status: "FAILED",
        errorCode: "ENQUEUE_FAILED",
      }),
    ).toMatchObject({ applied: false, status: state === "enqueued" ? "QUEUED" : "RUNNING" });
    expect(await events(job.id)).toHaveLength(0);
  }
});
test("동시 start와 응답 유실 후 같은 요청은 attempt 하나만 만들며 늦은 요청은 새 실행을 덮지 않는다", async () => {
  const track = await song();
  const { job } = await requestWaveformJob(ctx(), track.id);
  const input = { jobId: job.id, songId: track.id, videoId, expectedAttemptId: null };
  const starts = await Promise.all(Array.from({ length: 4 }, () => startWaveformJob(input)));
  expect(starts.filter((r) => r.started)).toHaveLength(1);
  expect(new Set(starts.map((r) => r.attemptId)).size).toBe(1);
  const old = starts[0]!.attemptId;
  expect(await startWaveformJob(input)).toMatchObject({
    attemptId: old,
    started: false,
    enqueuedAt: null,
  });
  const next = await startWaveformJob({ ...input, expectedAttemptId: old });
  expect(next.started).toBe(true);
  expect(next.attemptId).not.toBe(old);
  expect(await startWaveformJob(input)).toMatchObject({
    attemptId: next.attemptId,
    started: false,
  });
  expect(
    await completeWaveformJob({ jobId: job.id, attemptId: old!, status: "SUCCEEDED", result }),
  ).toMatchObject({ applied: false, attemptId: next.attemptId });
  expect(await saved(track.id)).toHaveLength(0);
  expect(await events(job.id)).toHaveLength(0);
});
test("변조된 식별자와 변경된 source는 시작하지 않으며 삭제된 Job은 명확한 404다", async () => {
  const track = await song();
  const { job } = await requestWaveformJob(ctx(), track.id);
  const input = {
    jobId: job.id,
    songId: track.id,
    videoId,
    expectedAttemptId: null,
    enqueuedAt: "2026-10-28T00:00:00Z",
  };
  for (const wrong of [
    { ...input, videoId: "lmnopqrstuv" },
    { ...input, songId: createEntityId() },
  ]) {
    await expect(recordWaveformEnqueued(wrong)).rejects.toMatchObject({
      code: "WAVEFORM_SOURCE_INVALID",
    });
    await expect(startWaveformJob(wrong)).rejects.toMatchObject({
      code: "WAVEFORM_SOURCE_INVALID",
    });
  }
  expect(await getRunnerWaveformJob(job.id)).toMatchObject({
    status: "QUEUED",
    attemptId: null,
    enqueuedAt: null,
  });
  await db
    .update(schema.song)
    .set({ youtubeId: "lmnopqrstuv" })
    .where(eq(schema.song.id, track.id));
  await expect(startWaveformJob(input)).rejects.toMatchObject({ code: "WAVEFORM_SOURCE_INVALID" });
  await db.delete(schema.song).where(eq(schema.song.id, track.id));
  await expect(recordWaveformEnqueued(input)).rejects.toMatchObject({
    code: "WAVEFORM_JOB_NOT_FOUND",
  });
  await expect(startWaveformJob(input)).rejects.toMatchObject({ code: "WAVEFORM_JOB_NOT_FOUND" });
});

test("현재 영상의 파형 JSON만 읽고 영상 변경·파형 부재·삭제를 구분한다", async () => {
  const track = await song();
  expect(await getSongWaveform(ctx(), track.id)).toBeNull();
  const { job } = await requestWaveformJob(ctx(), track.id);
  const attemptId = await start(job.id);
  await completeWaveformJob({ jobId: job.id, attemptId, status: "SUCCEEDED", result });
  expect(await getSongWaveform(ctx(), track.id)).toEqual(result);
  await db
    .update(schema.song)
    .set({ youtubeId: "lmnopqrstuv" })
    .where(eq(schema.song.id, track.id));
  expect(await getSongWaveform(ctx(), track.id)).toBeNull();
  await expect(getSongWaveform(ctx(accounts[0], "USER"), track.id)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  await db.delete(schema.song).where(eq(schema.song.id, track.id));
  await expect(getSongWaveform(ctx(), track.id)).rejects.toMatchObject({ code: "SONG_NOT_FOUND" });
});

test("동시 JSON 업로드는 Job·파형·알림을 한 번 저장하고 기존 RUNNING attempt를 무효화한다", async () => {
  const track = await song();
  const { job } = await requestWaveformJob(ctx(accounts[1]), track.id);
  const oldAttempt = await start(job.id);
  const copies = await Promise.all(
    Array.from({ length: 4 }, () => importSongWaveform(ctx(), track.id, result)),
  );
  expect(new Set(copies.map((j) => j.id))).toEqual(new Set([job.id]));
  expect(copies.every((j) => j.status === "SUCCEEDED")).toBe(true);
  expect(await getSongWaveform(ctx(), track.id)).toEqual(result);
  expect(await events(job.id)).toHaveLength(2);
  expect(await saved(track.id)).toHaveLength(1);
  expect(
    await completeWaveformJob({
      jobId: job.id,
      attemptId: oldAttempt,
      status: "FAILED",
      errorCode: "DLQ",
    }),
  ).toMatchObject({ applied: false, status: "SUCCEEDED" });
  expect((await getRunnerWaveformJob(job.id)).attemptId).not.toBe(oldAttempt);
  await expectPushJobs(job.id, 2);
  expect(await registrations(job.id)).toEqual([
    {
      organizationId: null,
      channel: "console",
      actorId: accounts[0],
      details: { jobId: job.id, replaced: false },
    },
  ]);
  const [unchanged] = await db.select().from(schema.song).where(eq(schema.song.id, track.id));
  expect(unchanged).toEqual(track);
});
test("JSON 업로드는 ADMIN과 현재 source를 검사하고 잘못된 입력·알림 실패는 기존 JSON을 보존한다", async () => {
  const track = await song();
  await expect(
    importSongWaveform(ctx(accounts[0], "USER"), track.id, result),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  const first = await importSongWaveform(ctx(), track.id, result);
  const changed = { ...result, peaks: { ...result.peaks, data: [-5, 5, -2, 2] } };
  const spy = vi
    .spyOn(notifications, "recordWaveformNotification")
    .mockRejectedValueOnce(new Error("import rollback"));
  try {
    await expect(importSongWaveform(ctx(), track.id, changed)).rejects.toThrow("import rollback");
  } finally {
    spy.mockRestore();
  }
  expect(await getSongWaveform(ctx(), track.id)).toEqual(result);
  expect(await events(first.id)).toHaveLength(1);
  expect(
    await db.select().from(schema.waveformJob).where(eq(schema.waveformJob.songId, track.id)),
  ).toHaveLength(1);
  await expect(
    importSongWaveform(ctx(), track.id, {
      ...result,
      source: { type: "youtube", id: "lmnopqrstuv" },
    }),
  ).rejects.toMatchObject({ code: "WAVEFORM_SOURCE_INVALID" });
  const second = await importSongWaveform(ctx(), track.id, changed);
  expect(second.id).not.toBe(first.id);
  expect(await registrations(second.id)).toEqual([
    {
      organizationId: null,
      channel: "console",
      actorId: accounts[0],
      details: { jobId: second.id, replaced: true },
    },
  ]);
  expect(await getSongWaveform(ctx(), track.id)).toEqual(changed);
});

test("동일 JSON이면 활성 Job과 알림만 완료하고 파형과 등록 이력은 유지한다", async () => {
  const track = await song();
  const first = await importSongWaveform(ctx(), track.id, result);
  const before = await saved(track.id);
  const operator = createOperatorContext(accounts[1]!, null);
  expect((await importSongWaveform(operator, track.id, result)).id).toBe(first.id);
  const { job } = await requestWaveformJob(ctx(), track.id);
  expect((await importSongWaveform(operator, track.id, result)).id).toBe(job.id);
  expect(await events(job.id)).toHaveLength(2);
  expect(await registrations(job.id)).toEqual([]);
  const worker = await requestWaveformJob(ctx(), track.id);
  await completeWaveformJob({
    jobId: worker.job.id,
    attemptId: await start(worker.job.id),
    status: "SUCCEEDED",
    result,
  });
  expect(await events(worker.job.id)).toHaveLength(1);
  expect(await registrations(worker.job.id)).toEqual([]);
  expect(await saved(track.id)).toEqual(before);
  expect(await registrations(first.id)).toEqual([
    {
      organizationId: null,
      channel: "console",
      actorId: accounts[0],
      details: { jobId: first.id, replaced: false },
    },
  ]);
});

test("Operator 교체 감사에 실패하면 작업·요청자·파형을 복원하고 곡 삭제 뒤에는 감사와 알림만 남긴다", async () => {
  const track = await song();
  await importSongWaveform(superContext, track.id, result);
  const { job } = await requestApprovedWaveformJob(superContext, track.id, [videoId]);
  const operator = createOperatorContext(delegated, organizationId);
  const changed = { ...result, peaks: { ...result.peaks, data: [-7, 7, -2, 2] } };
  const requesters = () =>
    db
      .select()
      .from(schema.waveformJobRequester)
      .where(eq(schema.waveformJobRequester.jobId, job.id));
  const write = vi
    .spyOn(audit, "insertConsoleAudit")
    .mockRejectedValueOnce(new Error("audit failure"));
  try {
    await expect(importSongWaveform(operator, track.id, changed)).rejects.toThrow("audit failure");
  } finally {
    write.mockRestore();
  }
  expect(await getRunnerWaveformJob(job.id)).toMatchObject({ status: "QUEUED", attemptId: null });
  expect(await requesters()).toEqual([{ jobId: job.id, accountId: firstSuper }]);
  expect(await getSongWaveform(ctx(), track.id)).toEqual(result);
  expect(await events(job.id)).toHaveLength(0);
  expect(await registrations(job.id)).toEqual([]);
  expect((await importSongWaveform(operator, track.id, changed)).id).toBe(job.id);
  expect(await requesters()).toHaveLength(2);
  const notices = await events(job.id);
  expect(notices).toMatchObject([{ recipientAccountId: firstSuper }]);
  await expectPushJobs(job.id, 1);
  const recipient = notices[0]!;
  const [accepted] = await db
    .update(schema.notificationDelivery)
    .set({
      status: "ACCEPTED",
      acceptedAt: new Date().toISOString(),
      lastErrorCode: "private-error",
    })
    .where(eq(schema.notificationDelivery.notificationId, recipient.id))
    .returning();
  const viewer = superContext;
  async function jobEvidence() {
    const { items } = await listConsoleAudit(viewer, { scope: "operator" }, "direct");
    return items.filter((row) => row.id === job.id || row.target.id === job.id);
  }
  const before = await jobEvidence();
  expect(before).toHaveLength(3);
  expect(before).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        id: job.id,
        action: "waveform.job",
        actor: { kind: "unknown" },
        target: { kind: "song", id: track.id },
        outcome: "success",
      }),
      expect.objectContaining({
        action: auditAction.waveformRegistered,
        actor: { kind: "operator", accountId: delegated },
        target: { kind: "job", id: job.id },
        evidence: { replaced: true },
      }),
      expect.objectContaining({
        id: accepted!.id,
        action: "notification.delivery",
        actor: { kind: "worker" },
        target: { kind: "job", id: job.id },
        outcome: "submitted",
      }),
    ]),
  );
  const response = JSON.stringify(before);
  for (const value of [
    firstSuper,
    recipient.id,
    accepted!.installationId,
    "private-error",
    track.title,
    videoId,
  ]) {
    expect(response).not.toContain(value);
  }

  await deleteSong(viewer, track.id);
  expect(await jobEvidence()).toEqual(before.filter((row) => row.id !== job.id));
  // 공용 응원법 이력과 섞이므로 이 곡의 삭제 기록이 첫 페이지에 있다고 가정하지 않는다.
  let content = await listConsoleAudit(viewer, { scope: "content" }, "direct");
  while (
    content.nextCursor &&
    !content.items.some(
      (row) => row.action === auditAction.songDeleted && row.target.id === track.id,
    )
  ) {
    const query = auditQuerySchema.parse({ scope: "content", cursor: content.nextCursor });
    content = await listConsoleAudit(viewer, query, "direct");
  }
  expect(content.items).toContainEqual(
    expect.objectContaining({
      action: auditAction.songDeleted,
      target: { kind: "song", id: track.id },
      evidence: { referenceId: albumId },
    }),
  );
  await expect(getWaveformJob(ctx(), job.id)).rejects.toMatchObject({
    code: "WAVEFORM_JOB_NOT_FOUND",
  });
  expect(await requesters()).toEqual([]);
  expect(await saved(track.id)).toEqual([]);
  expect(await events(job.id)).toHaveLength(1);
  expect(
    await db.$count(
      schema.notificationDelivery,
      inArray(
        schema.notificationDelivery.notificationId,
        notices.map((n) => n.id),
      ),
    ),
  ).toBe(1);
  expect(await registrations(job.id)).toEqual([
    {
      organizationId,
      channel: "operator",
      actorId: delegated,
      details: { jobId: job.id, replaced: true },
    },
  ]);
});

test("최초 슈퍼가 Operator로 등록하면 알림을 받지만 제출 직전 역할이 바뀌면 보류 건은 폐기한다", async () => {
  const track = await song();
  const job = await importSongWaveform(
    createOperatorContext(firstSuper, organizationId),
    track.id,
    result,
  );
  const notices = await events(job.id);
  expect(notices).toMatchObject([{ recipientAccountId: firstSuper }]);
  const [pending] = await db
    .select()
    .from(schema.notificationDelivery)
    .where(eq(schema.notificationDelivery.notificationId, notices[0]!.id));
  const next = await song();
  const { job: queued } = await requestApprovedWaveformJob(superContext, next.id, [videoId]);
  const own = eq(auth.member.userId, firstSuper);
  const revoke = vi.fn(async () => {
    await db.update(auth.member).set({ role: "editor" }).where(own);
  });
  try {
    await deliverNotification(
      pending!.id,
      async (_target, begin) => {
        await revoke();
        expect(await begin()).toBe(false);
      },
      new AbortController().signal,
      vi.fn(),
      organizationId,
    );
    expect(revoke).toHaveBeenCalledOnce();
    const [after] = await db
      .select()
      .from(schema.notificationDelivery)
      .where(eq(schema.notificationDelivery.id, pending!.id));
    expect(after).toMatchObject({
      status: "DISCARDED",
      lastErrorCode: "INELIGIBLE",
      acceptedAt: null,
    });
    expect(await events(job.id)).toEqual(notices);
    await completeForOrganization(
      {
        jobId: queued.id,
        attemptId: null,
        status: "FAILED",
        errorCode: "ENQUEUE_FAILED",
      },
      organizationId,
    );
    expect(await events(queued.id)).toEqual([]);
  } finally {
    await db.update(auth.member).set({ role: SYSTEM_ROLE.SUPER_ADMIN }).where(own);
  }
});

test("다른 조직과 Auth.js는 전환된 슈퍼를 수신자로 선택할 수 없다", async () => {
  for (const scope of [createEntityId(), null, undefined]) {
    const track = await song();
    const { job } = await requestApprovedWaveformJob(superContext, track.id, [videoId]);
    const input = {
      jobId: job.id,
      attemptId: null,
      status: "FAILED",
      errorCode: "ENQUEUE_FAILED",
    } as const;
    await expect(completeForOrganization(input, scope)).resolves.toMatchObject({ applied: true });
    expect(await events(job.id)).toEqual([]);
  }
});

const localJsonPath = process.env.P08_TEST_WAVEFORM_JSON;
test.skipIf(!localJsonPath)("실제 로컬 생성 JSON을 그대로 저장하고 재조회한다", async () => {
  const data = waveformDataSchema.parse(JSON.parse(readFileSync(localJsonPath!, "utf8")));
  const track = await song(
    data.source.id,
    data.source.id === "9yfrVqCcrS0" ? "내 이름 맑음" : "waveform fixture",
  );
  expect((await resolveOperatorSongs(ctx(), [data.source.id])).items).toEqual([
    {
      videoId: data.source.id,
      status: "matched",
      songId: track.id,
      title: track.title,
      editorHref: `/admin/edit/${track.slug}`,
    },
  ]);
  const job = await importSongWaveform(ctx(), track.id, data);
  expect(job.status).toBe("SUCCEEDED");
  const repeated = await Promise.all([
    importSongWaveform(ctx(), track.id, data),
    importSongWaveform(ctx(), track.id, data),
  ]);
  expect(repeated.map((row) => row.id)).toEqual([job.id, job.id]);
  expect(await getSongWaveform(ctx(), track.id)).toEqual(data);
  expect((await saved(track.id))[0]!.data).toEqual(data);
  expect(await events(job.id)).toHaveLength(1);
  const [after] = await db.select().from(schema.song).where(eq(schema.song.id, track.id));
  expect(after).toEqual(track);
});

test("Operator는 곡 식별과 파형 등록 결과에서 관리 화면 링크를 받지 않는다", async () => {
  const operator = createOperatorContext(delegated, organizationId);
  const source = "op-link0001";
  const track = await song(source);
  const waveform = { ...result, source: { ...result.source, id: source } };
  const { items } = await resolveOperatorSongs(operator, [source]);
  expect(items).toEqual([
    { videoId: source, status: "matched", songId: track.id, title: track.title, editorHref: null },
  ]);
  const job = await importSongWaveform(operator, track.id, waveform);
  expect(job.editorHref).toBeNull();
  expect(await events(job.id)).toEqual([]);
  await expectPushJobs(job.id, 0);
  await expect(importSongWaveform(operator, track.id, waveform)).resolves.toEqual(job);
  await expect(getWaveformJob(operator, job.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(getWaveformJob(ctx(), job.id)).resolves.toMatchObject({
    editorHref: `/admin/edit/${track.slug}`,
  });
  expect(await registrations(job.id)).toEqual([
    {
      organizationId,
      channel: "operator",
      actorId: delegated,
      details: { jobId: job.id, replaced: false },
    },
  ]);
});

test("operator는 입력 순서를 유지하며 영상 중복을 한 곡으로 축약하지 않는다", async () => {
  const one = await song("op-match001");
  await song("op-dupe0001");
  await song("op-dupe0001");
  expect(
    (await resolveOperatorSongs(ctx(), ["op-none0001", "op-match001", "op-dupe0001"])).items,
  ).toEqual([
    { videoId: "op-none0001", status: "missing" },
    {
      videoId: "op-match001",
      status: "matched",
      songId: one.id,
      title: one.title,
      editorHref: `/admin/edit/${one.slug}`,
    },
    { videoId: "op-dupe0001", status: "ambiguous", matchCount: 2 },
  ]);
  await expect(
    resolveOperatorSongs(ctx(accounts[0], "USER"), ["op-match001"]),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  const before = await saved(one.id);
  await db.update(schema.song).set({ youtubeId: "op-change01" }).where(eq(schema.song.id, one.id));
  await expect(
    importSongWaveform(ctx(), one.id, {
      ...result,
      source: { type: "youtube", id: "op-match001" },
    }),
  ).rejects.toMatchObject({ code: "WAVEFORM_SOURCE_INVALID" });
  expect(await saved(one.id)).toEqual(before);
});

test("operator 매칭은 legacy nullable 제목·slug를 관리자 DTO 규칙으로 정규화한다", async () => {
  const track = await song("op-empty001");
  await db.update(schema.song).set({ title: null, slug: null }).where(eq(schema.song.id, track.id));
  expect((await resolveOperatorSongs(ctx(), ["op-empty001"])).items).toEqual([
    { videoId: "op-empty001", status: "matched", songId: track.id, title: "", editorHref: null },
  ]);
});

test("operator의 생성 전용 등록은 Song 잠금 안에서 경합한 다른 결과를 보존한다", async () => {
  const track = await song("op-race0001");
  const first = { ...result, source: { type: "youtube" as const, id: "op-race0001" } };
  const second = { ...first, peaks: { ...first.peaks, data: [-30, 30, -10, 10] } };
  const results = await Promise.allSettled([
    importSongWaveform(ctx(), track.id, first, { replaceExisting: false }),
    importSongWaveform(ctx(), track.id, second, { replaceExisting: false }),
  ]);
  expect(results.filter((row) => row.status === "fulfilled")).toHaveLength(1);
  expect(results.find((row) => row.status === "rejected")).toMatchObject({
    reason: { code: "WAVEFORM_ALREADY_EXISTS" },
  });
  const winner = results[0]!.status === "fulfilled" ? first : second;
  expect(await getSongWaveform(ctx(), track.id)).toEqual(winner);
  const jobs = await db
    .select()
    .from(schema.waveformJob)
    .where(eq(schema.waveformJob.songId, track.id));
  expect(jobs).toHaveLength(1);
  expect(await events(jobs[0]!.id)).toHaveLength(1);
  await importSongWaveform(ctx(), track.id, winner === first ? second : first, {
    replaceExisting: true,
  });
  expect(await getSongWaveform(ctx(), track.id)).toEqual(winner === first ? second : first);
});
test("현재 영상과 다른 과거 JSON은 생성 전용 등록을 막지 않는다", async () => {
  const track = await song("op-stale001");
  await importSongWaveform(ctx(), track.id, {
    ...result,
    source: { type: "youtube", id: "op-stale001" },
  });
  await db
    .update(schema.song)
    .set({ youtubeId: "op-stale002" })
    .where(eq(schema.song.id, track.id));
  const next = { ...result, source: { type: "youtube" as const, id: "op-stale002" } };
  const job = await importSongWaveform(createOperatorContext(accounts[0]!, null), track.id, next, {
    replaceExisting: false,
  });
  expect(job.status).toBe("SUCCEEDED");
  expect(await registrations(job.id)).toEqual([
    {
      organizationId: null,
      channel: "operator",
      actorId: accounts[0],
      details: { jobId: job.id, replaced: true },
    },
  ]);
  expect(await getSongWaveform(ctx(), track.id)).toEqual(next);
});
