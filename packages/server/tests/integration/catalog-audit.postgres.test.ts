import { eq, inArray } from "drizzle-orm";
import { afterAll, expect, test, vi } from "vitest";
import { auditAction } from "../../src/audit/console-actions";
import { createEmptyAbility } from "../../src/auth/ability";
import { buildSuperAdminAbility } from "../../src/auth/console-ability";
import { getDatabase } from "../../src/db";
import { createEntityId } from "../../src/db/entity-id";
import {
  account,
  album,
  consoleAuditEvent,
  song,
  waveform,
  waveformJob,
  waveformJobRequester,
} from "../../src/db/schema";
import * as audit from "../../src/repositories/console-audit-repository";
import { createAlbum, deleteAlbum, editAlbum } from "../../src/services/album-service";
import { createSong, deleteSong, editSong, saveSongLyrics } from "../../src/services/song-service";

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

async function fixture() {
  const ctx = {
    user: { id: createEntityId() },
    organizationId: createEntityId(),
    ability: buildSuperAdminAbility(),
  };
  const cover = {
    name: "비공개 앨범명",
    slug: createEntityId(),
    color: "#123456",
    imgUrl: "https://example.invalid/private.webp",
    releaseDate: "2025-01-01",
    isVisible: false,
  };
  const { id: albumId } = await createAlbum(ctx, cover);
  const track = {
    albumId,
    title: "비공개 곡명",
    slug: createEntityId(),
    youtubeId: "abcdefghijk",
    hasOfficialCheer: false,
    isTitle: false,
    isVisible: false,
    order: 1,
    lrcText: "[00:01.00]가사 본문",
  };
  const { id: songId } = await createSong(ctx, track);
  const history = () =>
    db
      .select()
      .from(consoleAuditEvent)
      .where(eq(consoleAuditEvent.organizationId, ctx.organizationId))
      .orderBy(consoleAuditEvent.createdAt, consoleAuditEvent.id);
  return { ctx, cover, track, albumId, songId, history };
}

test("곡과 앨범의 실제 변경만 남기고 같은 공개 요청은 직렬화한다", async () => {
  const { ctx, cover, track, albumId, songId, history } = await fixture();
  await editAlbum(ctx, albumId, { ...cover, releaseDate: "2025-01-01T00:00:00" });
  await editSong(ctx, songId, track);
  await Promise.all([1, 2].map(() => editAlbum(ctx, albumId, { ...cover, isVisible: true })));
  await Promise.all(
    [1, 2].map(() => editSong(ctx, songId, { ...track, isVisible: true, order: 2 })),
  );
  await saveSongLyrics(ctx, songId, { youtubeId: track.youtubeId, lyrics: [] });
  await saveSongLyrics(ctx, songId, { youtubeId: track.youtubeId, lyrics: [] });
  const rows = await history();
  const visibility = { before: false, after: true };
  expect(rows.map(({ action, details }) => [action, details])).toEqual([
    [
      auditAction.albumCreated,
      { albumId, isVisible: false, fields: expect.arrayContaining(["name", "imgUrl"]) },
    ],
    [
      auditAction.songCreated,
      { albumId, songId, isVisible: false, fields: expect.arrayContaining(["title", "lyrics"]) },
    ],
    [auditAction.albumUpdated, { albumId, fields: ["isVisible"], visibility }],
    [auditAction.songUpdated, { albumId, songId, fields: ["order", "isVisible"], visibility }],
    [auditAction.songUpdated, { albumId, songId, fields: ["lyrics"] }],
  ]);
  for (const row of rows) expect(row).toMatchObject({ actorId: ctx.user.id, channel: "console" });
  for (const value of [cover.name, cover.imgUrl, track.title, track.youtubeId, "가사 본문"]) {
    expect(JSON.stringify(rows)).not.toContain(value);
  }
  await deleteAlbum(ctx, albumId);
});

test("거절·충돌은 성공 이력을 남기지 않고 감사 실패 시 곡과 앨범 삭제를 롤백한다", async () => {
  const { ctx, cover, track, albumId, songId, history } = await fixture();
  await expect(deleteSong({ ...ctx, ability: createEmptyAbility() }, songId)).rejects.toMatchObject(
    { code: "FORBIDDEN" },
  );
  await expect(createAlbum(ctx, cover)).rejects.toMatchObject({
    code: "ALBUM_SLUG_ALREADY_EXISTS",
  });
  await expect(editSong(ctx, songId, { ...track, slug: "different" })).rejects.toMatchObject({
    code: "SONG_SLUG_IMMUTABLE",
  });
  const write = vi.spyOn(audit, "insertConsoleAudit");
  try {
    write.mockRejectedValueOnce(new Error("audit failed"));
    await expect(deleteAlbum(ctx, albumId)).rejects.toThrow("audit failed");
  } finally {
    write.mockRestore();
  }
  expect(await db.$count(album, eq(album.id, albumId))).toBe(1);
  expect(await db.$count(song, eq(song.id, songId))).toBe(1);
  expect(await history()).toHaveLength(2);
  await deleteSong(ctx, songId);
  expect((await history()).at(-1)?.details).toEqual({
    albumId,
    songId,
    waveformCount: 0,
    waveformJobCount: 0,
    waveformRequesterCount: 0,
  });
  await deleteAlbum(ctx, albumId);
});

test("앨범 연쇄 삭제는 파형과 요청 연결을 중복 집계하지 않고 한 건만 남긴다", async () => {
  const { ctx, track, albumId, songId, history } = await fixture();
  await createSong(ctx, { ...track, slug: createEntityId() });
  const accounts = [createEntityId(), createEntityId()];
  await db
    .insert(account)
    .values(accounts.map((id) => ({ id, role: "ADMIN" as const, status: "ACTIVE" as const })));
  const videoId = track.youtubeId;
  const jobId = createEntityId();
  await db.insert(waveformJob).values([
    { id: jobId, songId, videoId },
    { id: createEntityId(), songId, videoId: "abcdefghijl" },
  ]);
  await db.insert(waveformJobRequester).values(accounts.map((accountId) => ({ jobId, accountId })));
  await db.insert(waveform).values({
    songId,
    videoId,
    data: {
      durationMs: 40,
      bucketSizeMs: 20,
      generationVersion: 1,
      source: { type: "youtube", id: videoId },
      peaks: {
        version: 1,
        sample_rate: 24000,
        samples_per_pixel: 480,
        bits: 8,
        length: 2,
        data: [-20, 20, -10, 10],
      },
    },
  });
  await deleteAlbum(ctx, albumId);
  const rows = await history();
  expect(rows).toHaveLength(4);
  expect(rows.at(-1)).toMatchObject({
    action: auditAction.albumDeleted,
    details: {
      albumId,
      songCount: 2,
      waveformCount: 1,
      waveformJobCount: 2,
      waveformRequesterCount: 2,
    },
  });
  expect(await db.$count(waveformJob, eq(waveformJob.songId, songId))).toBe(0);
  expect(await db.$count(waveformJobRequester, eq(waveformJobRequester.jobId, jobId))).toBe(0);
  expect(await db.$count(waveform, eq(waveform.songId, songId))).toBe(0);
  await db.delete(account).where(inArray(account.id, accounts));
});
