import { eq, sql } from "drizzle-orm";
import { afterAll, expect, test } from "vitest";

import { auditAction } from "../../src/audit/console-actions";
import { getDatabase } from "../../src/db";
import { createEntityId } from "../../src/db/entity-id";
import {
  album,
  consoleAdminEvent,
  consoleAuditEvent,
  song,
  waveformJob,
} from "../../src/db/schema";
import { recordConsoleAudit } from "../../src/services/console-audit";

const url = new URL(process.env.DATABASE_URL ?? "http://invalid");
if (
  !["postgres:", "postgresql:"].includes(url.protocol) ||
  url.search ||
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  !/^\/oioi_m7_test_[a-z0-9_]+$/.test(url.pathname) ||
  url.username !== process.env.M9_TEST_RUNTIME_APP_ROLE
)
  throw new Error("Isolated local PostgreSQL application role required");
const db = getDatabase();
afterAll(() => db.$client.end());

function scope() {
  return {
    id: createEntityId(),
    organizationId: createEntityId(),
    actor: { channel: "console", accountId: createEntityId() },
    outcome: "success",
  } as const;
}

test("조직 없는 이벤트는 호스트의 계정 단위 작업에만 DB가 허용한다", async () => {
  for (const source of [
    { channel: "console", actorId: createEntityId(), action: auditAction.mfaReset },
    { channel: "host", operatorUid: 1000, action: auditAction.sessionsRevoked },
  ] as const) {
    await expect(
      db.insert(consoleAuditEvent).values({
        ...source,
        id: createEntityId(),
        organizationId: null,
        outcome: "success",
        details: {},
      }),
    ).rejects.toMatchObject({
      cause: { code: "23514", constraint_name: "console_audit_event_scope" },
    });
  }
});

test("감사 ID가 충돌하면 업무 변경과 같은 트랜잭션의 첫 감사 기록까지 취소한다", async () => {
  const albumId = createEntityId();
  const event = {
    ...scope(),
    action: auditAction.albumCreated,
    details: { albumId, fields: ["name", "isVisible"], isVisible: true },
  } satisfies Parameters<typeof recordConsoleAudit>[1];
  await expect(
    db.transaction(async (tx) => {
      await tx.insert(album).values({
        id: albumId,
        slug: albumId,
        name: "합성 표지",
        imgUrl: "https://example.invalid/cover",
        color: "#000000",
      });
      await recordConsoleAudit(tx, event);
      await recordConsoleAudit(tx, event);
    }),
  ).rejects.toMatchObject({
    cause: { code: "23505", constraint_name: "console_audit_event_pkey" },
  });
  expect(await db.$count(album, eq(album.id, albumId))).toBe(0);
  expect(await db.$count(consoleAuditEvent, eq(consoleAuditEvent.id, event.id))).toBe(0);
});

test("기존 초대는 원장에 유지하고 재발송 근거는 원장 행마다 한 번만 보완한다", async () => {
  const event = {
    ...scope(),
    action: auditAction.invitationResent,
    details: { adminEventId: createEntityId() },
  };
  const original = {
    id: event.details.adminEventId,
    organizationId: event.organizationId,
    actorId: event.actor.accountId,
    action: "invite",
    targetId: createEntityId(),
    role: "editor",
  };
  await db.transaction(async (tx) => {
    await tx.insert(consoleAdminEvent).values(original);
    await recordConsoleAudit(tx, event);
  });
  await expect(
    db.transaction((tx) => recordConsoleAudit(tx, { ...event, id: createEntityId() })),
  ).rejects.toMatchObject({
    cause: { code: "23505", constraint_name: "console_audit_event_admin_link" },
  });
  const byOrg = eq(consoleAuditEvent.organizationId, event.organizationId);
  expect(await db.select().from(consoleAuditEvent).where(byOrg)).toEqual([
    {
      id: event.id,
      organizationId: original.organizationId,
      createdAt: expect.any(Date),
      channel: event.actor.channel,
      actorId: original.actorId,
      operatorUid: null,
      action: event.action,
      outcome: event.outcome,
      details: event.details,
    },
  ]);
  expect(
    await db.select().from(consoleAdminEvent).where(eq(consoleAdminEvent.id, original.id)),
  ).toMatchObject([original]);
});

test.each(["없는 원장", "다른 조직", "다른 수행자", "다른 행동"])(
  "재발송 근거로 %s 연결을 거절한다",
  async (reason) => {
    const event = {
      ...scope(),
      action: auditAction.invitationResent,
      details: { adminEventId: createEntityId() },
    };
    if (reason !== "없는 원장")
      await db.insert(consoleAdminEvent).values({
        id: event.details.adminEventId,
        organizationId: reason === "다른 조직" ? createEntityId() : event.organizationId,
        actorId: reason === "다른 수행자" ? createEntityId() : event.actor.accountId,
        action: reason === "다른 행동" ? "cancel" : "invite",
        targetId: createEntityId(),
        role: "editor",
      });
    await expect(db.transaction((tx) => recordConsoleAudit(tx, event))).rejects.toThrow();
    expect(await db.$count(consoleAuditEvent, eq(consoleAuditEvent.id, event.id))).toBe(0);
  },
);

test("외부 저장 요청과 결과는 구분하되 같은 요청의 결과를 중복 기록하지 않는다", async () => {
  const request = scope();
  await db.transaction((tx) =>
    recordConsoleAudit(tx, {
      ...request,
      action: auditAction.imageRequested,
      outcome: "requested",
      details: { kind: "home", assetId: createEntityId(), format: "webp", bytes: 2048 },
    }),
  );
  const result = {
    ...request,
    id: createEntityId(),
    action: auditAction.imageStored,
    details: { requestId: request.id },
  };
  for (const extra of [
    { organizationId: createEntityId() },
    { actor: { ...request.actor, accountId: createEntityId() } },
    { details: { requestId: createEntityId() } },
    { action: auditAction.mailSubmission, outcome: "submitted" } as const,
  ]) {
    await expect(
      db.transaction((tx) => recordConsoleAudit(tx, { ...result, ...extra })),
    ).rejects.toThrow("CONSOLE_AUDIT_LINK_INVALID");
  }
  await db.transaction((tx) => recordConsoleAudit(tx, result));
  await expect(
    db.transaction((tx) => recordConsoleAudit(tx, { ...result, id: createEntityId() })),
  ).rejects.toMatchObject({
    cause: { code: "23505", constraint_name: "console_audit_event_request_link" },
  });
  expect(
    await db.$count(
      consoleAuditEvent,
      eq(consoleAuditEvent.organizationId, request.organizationId),
    ),
  ).toBe(2);
});

test("성공한 파형 Job만 연결하고 원본 삭제 이후에도 등록 근거는 하나만 남긴다", async () => {
  const albumId = createEntityId();
  const songId = createEntityId();
  const jobId = createEntityId();
  const event = {
    ...scope(),
    action: auditAction.waveformRegistered,
    details: { jobId, replaced: false },
  };
  await db.transaction(async (tx) => {
    await tx.insert(album).values({
      id: albumId,
      name: "합성 앨범",
      slug: albumId,
      imgUrl: "https://example.invalid/a",
      color: "#000000",
    });
    await tx.insert(song).values({ id: songId, albumId });
    await tx.insert(waveformJob).values({ id: jobId, songId, videoId: "12345678901" });
  });
  await expect(db.transaction((tx) => recordConsoleAudit(tx, event))).rejects.toThrow(
    "CONSOLE_AUDIT_LINK_INVALID",
  );
  await db.transaction(async (tx) => {
    const now = new Date().toISOString();
    await tx
      .update(waveformJob)
      .set({ status: "SUCCEEDED", attemptId: createEntityId(), startedAt: now, finishedAt: now })
      .where(eq(waveformJob.id, jobId));
    await recordConsoleAudit(tx, event);
  });
  await expect(
    db.transaction((tx) => recordConsoleAudit(tx, { ...event, id: createEntityId() })),
  ).rejects.toMatchObject({
    cause: { code: "23505", constraint_name: "console_audit_event_job_link" },
  });
  await db.delete(album).where(eq(album.id, albumId));
  expect(await db.$count(waveformJob, eq(waveformJob.id, jobId))).toBe(0);
  expect(await db.$count(consoleAuditEvent, eq(consoleAuditEvent.id, event.id))).toBe(1);
});

test("앱 역할은 감사 이력을 수정하거나 삭제·초기화할 수 없다", async () => {
  for (const statement of [
    sql`update ${consoleAuditEvent} set id = id where false`,
    sql`delete from ${consoleAuditEvent} where false`,
    sql`truncate table ${consoleAuditEvent}`,
  ]) {
    await expect(
      db.transaction(async (tx) => {
        await tx.execute(statement);
        tx.rollback();
      }),
    ).rejects.toMatchObject({ cause: { code: "42501" } });
  }
});
