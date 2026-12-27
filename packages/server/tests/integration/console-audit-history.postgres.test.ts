import { eq, sql } from "drizzle-orm";
import { afterAll, expect, test, vi } from "vitest";
import { auditQuerySchema } from "@oioi-bwg/contracts/console-audit";
import {
  buildSuperAdminAbility,
  buildDelegatedConsoleAbility,
} from "../../src/auth/console-ability";
import { listConsoleAudit } from "../../src/services/console-audit-query";
import * as auditRepo from "../../src/repositories/console-audit-repository";

import { auditAction } from "../../src/audit/console-actions";
import { getDatabase, type Transaction } from "../../src/db";
import { createEntityId } from "../../src/db/entity-id";
import * as schema from "../../src/db/schema";
import { listBusinessHistory } from "../../src/repositories/console-audit-history-repository";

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

test("조회 결과만 한 번 기록하고 새 조회가 생겨도 다음 페이지에 끼어들지 않는다", async () => {
  const organizationId = createEntityId();
  const actorId = createEntityId();
  const ctx = { organizationId, user: { id: actorId }, ability: buildSuperAdminAbility() };
  const ids = Array.from({ length: 26 }, () => createEntityId());
  const base = {
    organizationId,
    actorId,
    channel: "console",
    action: auditAction.loginSucceeded,
    outcome: "success",
    details: { method: "betterAuth" },
  };
  await db
    .insert(schema.consoleAuditEvent)
    .values([
      ...ids.map((id) => ({ ...base, id, createdAt: new Date("2020-01-01T00:00:00Z") })),
      { ...base, id: createEntityId(), organizationId: createEntityId() },
    ]);
  const query = { scope: "access" } as const;
  const first = await listConsoleAudit(ctx, query, "direct");
  expect(first.items).toHaveLength(25);
  const next = auditQuerySchema.parse({ ...query, cursor: first.nextCursor });
  const second = await listConsoleAudit(ctx, next, "automatic");
  expect(second.nextCursor).toBeNull();
  expect([...first.items, ...second.items].map((row) => row.id)).toEqual(ids.sort().reverse());
  await expect(
    listConsoleAudit({ ...ctx, ability: buildDelegatedConsoleAbility({}) }, query, "direct"),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  const insert = vi
    .spyOn(auditRepo, "insertConsoleAudit")
    .mockRejectedValueOnce(new Error("private"));
  try {
    await expect(listConsoleAudit(ctx, query, "retry")).rejects.toThrow(
      /^CONSOLE_AUDIT_QUERY_FAILED$/,
    );
  } finally {
    insert.mockRestore();
  }
  const rows = await db
    .select()
    .from(schema.consoleAuditEvent)
    .where(eq(schema.consoleAuditEvent.organizationId, organizationId));
  expect(
    rows.filter((row) => row.action === auditAction.auditResponse).map((row) => row.details),
  ).toEqual(
    expect.arrayContaining([
      { scope: "access", source: "direct", count: 25, includedReads: false },
      { scope: "access", source: "automatic", count: 1, includedReads: false },
    ]),
  );
  expect(rows).toHaveLength(29);
  const ordinary = await listConsoleAudit(ctx, query, "direct");
  expect(ordinary.items.some((row) => row.action === auditAction.auditResponse)).toBe(false);
  const inclusive = await listConsoleAudit(ctx, { ...query, reads: "include" }, "direct");
  expect(inclusive.items.filter((row) => row.action === auditAction.auditResponse)).toHaveLength(3);
});

test("초대 원장을 보완 행과 연결하고 오염된 상세는 진단이나 응답에 노출하지 않는다", async () => {
  const organizationId = createEntityId(),
    actorId = createEntityId(),
    targetId = createEntityId(),
    id = createEntityId();
  const ctx = { organizationId, user: { id: actorId }, ability: buildSuperAdminAbility() };
  await db
    .insert(schema.consoleAdminEvent)
    .values({ id, organizationId, actorId, action: "invite", targetId, role: "private" });
  const base = { organizationId, actorId, channel: "console", outcome: "success" };
  await db.insert(schema.consoleAuditEvent).values({
    ...base,
    id: createEntityId(),
    action: auditAction.invitationResent,
    details: { adminEventId: id },
  });
  const result = await listConsoleAudit(ctx, { scope: "admin" }, "direct");
  expect(result.items).toMatchObject([
    { action: auditAction.invitationResent, target: { id: targetId, kind: "invitation" } },
  ]);
  expect(JSON.stringify(result)).not.toContain("private");
  await db.insert(schema.consoleAuditEvent).values({
    ...base,
    id: createEntityId(),
    action: auditAction.loginSucceeded,
    details: { method: "betterAuth", email: "private" },
  });
  await expect(listConsoleAudit(ctx, { scope: "all" }, "direct")).rejects.toThrow(
    /^CONSOLE_AUDIT_QUERY_FAILED$/,
  );
});

// 여러 테스트가 같은 원장을 공유하므로 합성 이력은 커밋하지 않는다.
async function withHistory(run: (tx: Transaction) => Promise<void>) {
  const rollback = new Error("discard test history");
  await db
    .transaction(async (tx) => {
      await run(tx);
      throw rollback;
    })
    .catch((error: unknown) => {
      if (error !== rollback) throw error;
    });
}

test("조직과 마이크로초를 보존하고 같은 업무의 보완 행이 있을 때만 원장을 제외한다", () =>
  withHistory(async (tx) => {
    const organizationId = createEntityId();
    const other = createEntityId();
    const actorId = createEntityId();
    const targetId = createEntityId();
    const invitationId = createEntityId();
    const at = "2100-01-01T00:00:00.123456Z";
    const earlier = "2100-01-01T00:00:00.123455Z";
    const base = { organizationId, actorId, targetId, createdAt: sql`${at}::timestamptz` };
    const accept = createEntityId();
    const assign = createEntityId();
    await tx
      .insert(schema.consoleAdminRegistration)
      .values({ organizationId, accountId: targetId, invitationId });
    await tx.insert(schema.consoleAdminEvent).values([
      { ...base, id: accept, action: "accept", role: "private", actions: ["private"] },
      { ...base, id: assign, action: "assign", createdAt: sql`${earlier}::timestamptz` },
      { ...base, organizationId: other, action: "accept" },
    ]);
    const supplemental = {
      channel: "console",
      actorId,
      organizationId,
      outcome: "success",
    };
    await tx.insert(schema.consoleAuditEvent).values({
      ...supplemental,
      id: createEntityId(),
      organizationId: other,
      action: auditAction.roleReplaced,
      details: { adminEventId: assign },
    });
    for (const [action, event] of [
      ["invite", auditAction.invitationResent],
      ["assign", auditAction.roleReplaced],
      ["revoke", auditAction.roleRevoked],
    ] as const) {
      const id = createEntityId();
      await tx.insert(schema.consoleAdminEvent).values({ ...base, id, action });
      await tx.insert(schema.consoleAuditEvent).values({
        ...supplemental,
        id: createEntityId(),
        action: event,
        details: { adminEventId: id },
      });
    }
    const first = await listBusinessHistory(tx, organizationId, { scope: "admin" }, 1);
    expect(first).toMatchObject([{ at, id: accept, actorId, targetId, invitationId }]);
    expect(JSON.stringify(first)).not.toContain("private");
    const cursor = { at, id: accept, origin: "admin" as const };
    expect(
      await listBusinessHistory(tx, organizationId, { scope: "admin", cursor }, 10),
    ).toMatchObject([{ at: earlier, id: assign, invitationId: null }]);
    expect(await listBusinessHistory(tx, other, { scope: "admin" }, 10)).toMatchObject([
      { action: "accept", invitationId: null },
    ]);
    expect(await listBusinessHistory(tx, organizationId, { scope: "access" }, 1)).toEqual([]);
  }));

test("시각과 ID가 겹치는 공용 이력을 원장 순으로 조회하고 파형 종료와 제공자 접수만 표시한다", () =>
  withHistory(async (tx) => {
    const id = createEntityId();
    const organizationId = createEntityId();
    const accountId = createEntityId();
    const songId = createEntityId();
    const albumId = createEntityId();
    const guideId = createEntityId();
    const at = "2100-01-01T00:00:00.123000Z";
    await tx.insert(schema.account).values({ id: accountId, role: "ADMIN", status: "ACTIVE" });
    await tx.insert(schema.album).values({
      id: albumId,
      name: "private",
      slug: albumId,
      imgUrl: "https://example.invalid/private",
      color: "#000000",
    });
    await tx
      .insert(schema.song)
      .values({ id: songId, albumId, slug: songId, youtubeId: "abcdefghijk", lyrics: [] });
    await tx.insert(schema.cheerGuide).values({ id: guideId, songId, mode: "CONCERT" });
    const guide = { id, cheerGuideId: guideId, createdAt: at };
    await tx.insert(schema.cheerGuideSnapshot).values({
      ...guide,
      versionNo: 2,
      lyrics: [],
      referenceYoutubeId: "private",
      sourceType: "FANDOM",
      changeSummary: "private",
    });
    await tx.insert(schema.cheerGuidePublication).values({
      ...guide,
      publicationNo: 1,
      snapshotId: id,
      actorAccountId: accountId,
      action: "PUBLISH",
      reason: "private",
    });
    await tx.insert(schema.waveformJob).values([
      { id, songId, videoId: "abcdefghijk", status: "FAILED", finishedAt: at, errorCode: "DLQ" },
      { songId, videoId: "abcdefghijk", status: "QUEUED", createdAt: at },
    ]);
    const installationId = createEntityId();
    await tx.insert(schema.pushInstallation).values({
      id: installationId,
      accountId,
      mfaVersion: 1,
      fid: "private-" + installationId,
      expiresAt: at,
    });
    for (const [status, acceptedAt] of [
      ["DISCARDED", at],
      ["OUTCOME_UNKNOWN", null],
      ["ACCEPTED", null],
      ["ACCEPTED", at],
    ] as const) {
      const notificationId = createEntityId();
      await tx.insert(schema.notification).values({
        id: notificationId,
        recipientAccountId: accountId,
        type: "WAVEFORM_FAILED",
        resourceType: "WAVEFORM_JOB",
        resourceId: id,
        eventKey: "private-" + notificationId,
      });
      await tx.insert(schema.notificationDelivery).values({
        id: status === "ACCEPTED" && acceptedAt ? id : createEntityId(),
        status,
        notificationId,
        installationId,
        bindingVersion: 1,
        expiresAt: at,
        acceptedAt,
        lastErrorCode: "private",
      });
    }
    // 공용 이력에 다른 테스트의 과거 콘텐츠가 남아도 이 작업의 모든 전달 건을 함께 검사한다.
    const history = await listBusinessHistory(tx, organizationId, { scope: "all" }, 8);
    const page = history.filter((row) => row.id === id || row.targetId === id);
    expect(page).toMatchObject([
      {
        id,
        at,
        origin: "snapshot",
        action: "guide.snapshot",
        actorId: null,
        targetId: guideId,
        version: 2,
      },
      {
        id,
        at,
        origin: "publication",
        action: "guide.publish",
        actorId: accountId,
        targetId: guideId,
        version: 1,
      },
      { id, at, origin: "job", status: "FAILED", errorCode: "DLQ", targetId: songId },
      { id, at, origin: "delivery", status: "ACCEPTED", targetId: id, actorId: null },
    ]);
    expect(JSON.stringify(page)).not.toContain("private");
    const cursor = { at, id, origin: "snapshot" as const };
    expect(await listBusinessHistory(tx, organizationId, { scope: "content", cursor }, 1)).toEqual([
      page[1],
    ]);
    expect(await listBusinessHistory(tx, organizationId, { scope: "operator" }, 2)).toEqual(
      page.slice(2),
    );
  }));
