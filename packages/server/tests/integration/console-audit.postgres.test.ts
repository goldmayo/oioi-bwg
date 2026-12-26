import { eq, sql } from "drizzle-orm";
import { afterAll, expect, test, vi } from "vitest";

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
import {
  buildSuperAdminAbility,
  buildDelegatedConsoleAbility,
} from "../../src/auth/console-ability";
import { AppError } from "../../src/errors/app-error";
import {
  readAuditedPage,
  recordAuthLimit,
  recordSensitiveDenial,
} from "../../src/services/console-access-audit";
import * as audit from "../../src/repositories/console-audit-repository";
import { storeConsoleImage } from "../../src/services/console-image-storage";
import {
  PublicAssetUploadRejected,
  uploadPublicAsset,
} from "../../src/storage/upload-public-asset";

vi.mock(import("../../src/storage/upload-public-asset"), async (original) => ({
  ...(await original()),
  uploadPublicAsset: vi.fn(),
}));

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

test("조직 없는 계정 작업의 주체가 다르거나 전체 세션 회수인 경우 DB가 거부한다", async () => {
  for (const source of [
    { channel: "console", actorId: createEntityId(), action: auditAction.loginSucceeded },
    { channel: "console", actorId: createEntityId(), action: auditAction.adminListResponse },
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

test("감사 조회는 조직의 슈퍼만 호출하고 검증된 응답의 범위와 건수만 기록한다", async () => {
  const { actor, organizationId } = scope();
  const ctx = { organizationId, user: { id: actor.accountId }, ability: buildSuperAdminAbility() };
  const query = { scope: "content", source: "retry" } as const;
  const page = { items: [{ id: createEntityId() }], nextCursor: "private" };
  const read = vi.fn(async () => page);
  await expect(
    readAuditedPage({ ...ctx, ability: buildDelegatedConsoleAbility({}) }, query, read),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(read).not.toHaveBeenCalled();
  await expect(readAuditedPage(ctx, query, read)).resolves.toBe(page);
  expect(read).toHaveBeenCalledWith(expect.anything(), organizationId);
  const insert = vi.spyOn(audit, "insertConsoleAudit").mockRejectedValueOnce(new Error("storage"));
  try {
    await expect(readAuditedPage(ctx, query, read)).rejects.toThrow("storage");
  } finally {
    insert.mockRestore();
  }
  const events = await db
    .select({ action: consoleAuditEvent.action, details: consoleAuditEvent.details })
    .from(consoleAuditEvent)
    .where(eq(consoleAuditEvent.organizationId, organizationId));
  expect(events).toHaveLength(2);
  expect(events).toEqual(
    expect.arrayContaining([
      { action: auditAction.accessDenied, details: { operation: "audit", code: "FORBIDDEN" } },
      { action: auditAction.auditResponse, details: { ...query, count: 1 } },
    ]),
  );
});

test("민감 업무 거절은 주체를 확인한 경우만 기록하며 장애 시 원문을 남기지 않는다", async () => {
  const { actor } = scope();
  const ctx = {
    organizationId: null,
    user: { id: actor.accountId },
    ability: buildSuperAdminAbility(),
  };
  const forbidden = new AppError("FORBIDDEN");
  await recordSensitiveDenial(forbidden, undefined, "content");
  await recordSensitiveDenial(forbidden, { ...ctx, organizationId: undefined }, "content");
  await recordSensitiveDenial(new AppError("UNAUTHENTICATED"), ctx, "content");
  await recordSensitiveDenial(forbidden, ctx, "content");
  const events = await db
    .select()
    .from(consoleAuditEvent)
    .where(eq(consoleAuditEvent.actorId, actor.accountId));
  expect(events).toMatchObject([
    { action: auditAction.accessDenied, organizationId: null, details: { operation: "content" } },
  ]);
  const insert = vi
    .spyOn(audit, "insertConsoleAudit")
    .mockRejectedValue(new Error("private@example.invalid"));
  const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    await recordSensitiveDenial(forbidden, ctx, "content");
    await recordAuthLimit(null, "mfa");
    expect(warning.mock.calls).toEqual([
      ["CONSOLE_AUDIT_WRITE_FAILED", auditAction.accessDenied],
      ["CONSOLE_AUDIT_WRITE_FAILED", auditAction.authLimited],
    ]);
  } finally {
    insert.mockRestore();
    warning.mockRestore();
  }
});

test("최초 공개 근거가 없는 응원법 이관 작업은 기록할 수 없다", async () => {
  await expect(
    db.transaction((tx) =>
      recordConsoleAudit(tx, {
        id: createEntityId(),
        organizationId: null,
        actor: { channel: "host", uid: 1000 },
        action: auditAction.guidesTransferred,
        outcome: "success",
        details: { batchId: createEntityId(), jobId: createEntityId(), count: 1 },
      }),
    ),
  ).rejects.toThrow("CONSOLE_AUDIT_LINK_INVALID");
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

test.each([
  "요청 기록 실패",
  "결과 기록 실패",
  "커밋 응답 유실",
  "지속 장애",
  "거절",
  "시간 초과",
  "성공",
])("모의 이미지 저장 시 %s를 구분하고 중복 전송하지 않는다", async (scenario) => {
  const user = { id: createEntityId() };
  const ctx = { user, organizationId: null, ability: buildSuperAdminAbility() };
  const storage = vi.mocked(uploadPublicAsset).mockReset();
  const insert = vi.spyOn(audit, "insertConsoleAudit");
  const error = new Error("unavailable");
  const url = "https://example.invalid/private";
  storage.mockImplementationOnce(async () => {
    if (scenario === "거절") throw new PublicAssetUploadRejected();
    if (scenario === "시간 초과") throw error;
    if (scenario === "결과 기록 실패") insert.mockRejectedValueOnce(error);
    if (scenario === "커밋 응답 유실") {
      insert.mockImplementationOnce(async (_tx, event) => {
        // 별도 연결에 결과가 이미 커밋됐지만 호출자에게는 오류가 돌아온 상황이다.
        await db.transaction((tx) => recordConsoleAudit(tx, event));
        throw error;
      });
    }
    if (scenario === "지속 장애") insert.mockRejectedValue(error);
    return { url };
  });
  if (scenario === "요청 기록 실패") insert.mockRejectedValueOnce(error);
  try {
    const image = {
      format: "jpeg" as const,
      body: Buffer.from("private"),
      width: 2,
      height: 1,
      variants: [],
    };
    const result = storeConsoleImage(ctx, "album", image);
    if (scenario === "성공" || scenario === "결과 기록 실패" || scenario === "커밋 응답 유실")
      await expect(result).resolves.toEqual({ url });
    else await expect(result).rejects.toThrow();
    const rows = await db
      .select()
      .from(consoleAuditEvent)
      .where(eq(consoleAuditEvent.actorId, user.id))
      .orderBy(consoleAuditEvent.createdAt, consoleAuditEvent.id);
    if (scenario === "요청 기록 실패") {
      expect(storage).not.toHaveBeenCalled();
      expect(rows).toEqual([]);
      return;
    }
    expect(storage).toHaveBeenCalledOnce();
    const assetId = storage.mock.calls[0]![0].objectKey.split("/").at(-1)!.split(".")[0];
    expect(rows[0]).toMatchObject({
      organizationId: null,
      action: auditAction.imageRequested,
      outcome: "requested",
    });
    expect(rows[0]!.details).toEqual({
      kind: "album",
      assetId,
      format: "jpeg",
      bytes: image.body.length,
    });
    expect(JSON.stringify(rows)).not.toContain("private");
    if (scenario === "시간 초과" || scenario === "지속 장애") expect(rows).toHaveLength(1);
    else {
      expect(rows).toHaveLength(2);
      expect(rows[1]).toMatchObject({
        action: auditAction.imageStored,
        outcome: scenario === "거절" ? "failed" : "success",
        details: { requestId: rows[0]!.id },
      });
    }
  } finally {
    insert.mockRestore();
  }
});

test.each([
  ["저장 성공", 3, "success"],
  ["두 번째 파생본 거절", 2, "failed"],
  ["기본 파일 거절", 3, "failed"],
  ["파생본 응답 유실", 2, undefined],
  ["결과 기록 재시도", 3, "success"],
] as const)("앨범 표지 묶음의 %s를 한 요청으로 대조한다", async (scenario, count, outcome) => {
  const user = { id: createEntityId() };
  const ctx = { user, organizationId: null, ability: buildSuperAdminAbility() };
  const image = {
    format: "jpeg" as const,
    width: 300,
    height: 300,
    body: Buffer.alloc(100),
    variants: [
      { width: 96, body: Buffer.alloc(10) },
      { width: 192, body: Buffer.alloc(20) },
    ],
  };
  const insert = vi.spyOn(audit, "insertConsoleAudit");
  const storage = vi.mocked(uploadPublicAsset).mockReset();
  storage.mockImplementation(async ({ objectKey }) => {
    if (storage.mock.calls.length === count) {
      if (outcome === "failed") throw new PublicAssetUploadRejected();
      if (!outcome) throw new Error("timeout");
      if (scenario === "결과 기록 재시도") insert.mockRejectedValueOnce(new Error("unavailable"));
    }
    return { url: "https://example.invalid/" + objectKey };
  });
  try {
    const result = storeConsoleImage(ctx, "album", image);
    if (outcome === "success")
      await expect(result).resolves.toEqual({ url: expect.stringMatching(/\/300\.jpg$/) });
    else await expect(result).rejects.toThrow();
    const rows = await db
      .select()
      .from(consoleAuditEvent)
      .where(eq(consoleAuditEvent.actorId, user.id))
      .orderBy(consoleAuditEvent.createdAt, consoleAuditEvent.id);
    const assetId = storage.mock.calls[0]![0].objectKey.split("/")[3];
    const prefix = `images/albums/v1/${assetId}/96-192/`;
    expect(storage.mock.calls.map(([file]) => file.objectKey)).toEqual(
      ["96.webp", "192.webp", "300.jpg"].slice(0, count).map((name) => prefix + name),
    );
    expect(rows).toHaveLength(outcome ? 2 : 1);
    expect(rows[0]!.action).toBe(auditAction.imageRequested);
    expect(rows[0]!.details).toEqual({ kind: "album", format: "jpeg", assetId, bytes: 130 });
    if (outcome)
      expect(rows[1]).toMatchObject({
        action: auditAction.imageStored,
        outcome,
        details: { requestId: rows[0]!.id },
      });
  } finally {
    insert.mockRestore();
    storage.mockReset();
  }
});

test.each([null, createEntityId()])(
  "외부 저장 요청과 결과는 같은 범위에 한 번만 연결한다 (%s)",
  async (organizationId) => {
    const request = { ...scope(), organizationId };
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
      { organizationId: organizationId ? null : createEntityId() },
      { organizationId: createEntityId() },
      { actor: { ...request.actor, accountId: createEntityId() } },
      { details: { requestId: createEntityId() } },
      {
        organizationId: organizationId ?? createEntityId(),
        action: auditAction.mailSubmission,
        outcome: "submitted",
      } as const,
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
      await db.$count(consoleAuditEvent, eq(consoleAuditEvent.actorId, request.actor.accountId)),
    ).toBe(2);
  },
);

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
