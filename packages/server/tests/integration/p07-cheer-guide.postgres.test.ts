import type { SaveAdminSongLyrics } from "@oioi-bwg/contracts/song";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

import * as schema from "@oioi-bwg/server/db/schema";
import { buildAbility } from "@oioi-bwg/server/auth/ability";
import {
  createAdminCheerGuide,
  listAdminCheerGuides,
  deleteEmptyCheerGuide,
} from "@oioi-bwg/server/services/cheer-guide-service";
import { deleteAlbum, getAlbumDetailBySlug } from "@oioi-bwg/server/services/album-service";
import {
  deleteSong,
  editSong,
  getAdminSongEditorBySlug,
  getAdminSongInformation,
  getSongDetailBySlug,
  saveSongLyrics,
} from "@oioi-bwg/server/services/song-service";
import {
  importLegacyGuide,
  legacyGuideSourceFingerprint,
  planLegacyGuideImport,
} from "@oioi-bwg/server/services/cheer-guide-import-service";
import {
  getAdminCheerGuideEditor,
  saveAdminCheerGuideDraft,
} from "@oioi-bwg/server/services/cheer-guide-draft-service";
import { createEntityId } from "@oioi-bwg/server/db/entity-id";
import { auditAction } from "../../src/audit/console-actions";
import * as audit from "../../src/repositories/console-audit-repository";

vi.mock("@oioi-bwg/server/db", () => ({ getDatabase: () => database }));

function isolatedUrl(value: string | undefined) {
  const url = new URL(value ?? "http://invalid");
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["localhost", "127.0.0.1"].includes(url.hostname) ||
    !/^\/oioi_m7_test_[a-z0-9_]+$/.test(url.pathname)
  )
    throw new Error("Isolated local PostgreSQL integration database required");
  return url;
}
const url = isolatedUrl(process.env.DATABASE_URL);
const ownerUrl = isolatedUrl(process.env.M7_TEST_POSTGRES_VERIFICATION_URL);
if (url.host !== ownerUrl.host || url.pathname !== ownerUrl.pathname) {
  throw new Error("Verification connection must target the same isolated database");
}
const client = postgres(url.toString(), { max: 4, connection: { statement_timeout: 10_000 } });
const owner = postgres(ownerUrl.toString(), { max: 1, connection: { statement_timeout: 10_000 } });
const observedQueries: string[] = [];
const database = drizzle(client, {
  schema,
  logger: { logQuery: (query) => observedQueries.push(query) },
});
afterAll(async () => {
  await client.end();
  await owner.end();
});

const lyrics = [
  {
    startTime: 72.125,
    isExtra: true,
    segments: [{ text: "네임콜", isCheer: true, isEcho: false, startTimeOffset: 0.125 }],
  },
];
let accountId: string;
let albumId: string;
let songId: string;
let concertId: string;
let festivalId: string;
let concertSnapshotId: string;
let festivalSnapshotId: string;
let concertPublicationId: string;
let festivalPublicationId: string;

beforeAll(async () => {
  const [account] = await database
    .insert(schema.account)
    .values({ role: "ADMIN", status: "ACTIVE" })
    .returning();
  accountId = account!.id;
  const [album] = await database
    .insert(schema.album)
    .values({
      name: "P07",
      slug: "p07-constraints",
      imgUrl: "https://example.invalid/cover.webp",
      color: "#123456",
    })
    .returning();
  albumId = album!.id;
  const [song] = await database
    .insert(schema.song)
    .values({ albumId, slug: "p07-original", youtubeId: "timing-video", lyrics })
    .returning();
  songId = song!.id;
  const guides = await database
    .insert(schema.cheerGuide)
    .values([
      { songId, mode: "CONCERT", legacyWriteTarget: true },
      { songId, mode: "FESTIVAL" },
    ])
    .returning();
  [concertId, festivalId] = guides.map(({ id }) => id) as [string, string];
  const snapshots = await database
    .insert(schema.cheerGuideSnapshot)
    .values([
      {
        ...snapshotInput(),
        sourceType: "OFFICIAL",
        sourceUrl: "https://example.invalid/official",
        createdByAccountId: accountId,
      },
      { ...snapshotInput(), cheerGuideId: festivalId },
    ])
    .returning();
  [concertSnapshotId, festivalSnapshotId] = snapshots.map(({ id }) => id) as [string, string];
  const publications = await database
    .insert(schema.cheerGuidePublication)
    .values([
      publicationInput(),
      { ...publicationInput(), cheerGuideId: festivalId, snapshotId: festivalSnapshotId },
    ])
    .returning();
  [concertPublicationId, festivalPublicationId] = publications.map(({ id }) => id) as [
    string,
    string,
  ];
  await database
    .update(schema.cheerGuide)
    .set({ currentPublicationId: concertPublicationId })
    .where(eq(schema.cheerGuide.id, concertId));
  await database
    .update(schema.cheerGuide)
    .set({ currentPublicationId: festivalPublicationId })
    .where(eq(schema.cheerGuide.id, festivalId));
});

function snapshotInput(): typeof schema.cheerGuideSnapshot.$inferInsert {
  return {
    cheerGuideId: concertId,
    versionNo: 1,
    lyrics,
    referenceYoutubeId: "timing-video",
    sourceType: "FANDOM",
    changeSummary: "기존 응원법 이관",
  };
}
function publicationInput(): typeof schema.cheerGuidePublication.$inferInsert {
  return {
    cheerGuideId: concertId,
    publicationNo: 1,
    action: "PUBLISH",
    snapshotId: concertSnapshotId,
    actorAccountId: accountId,
    reason: "기존 공개 상태 보존",
  };
}

test("Domain §8.0 preserves UUIDv7, complete lyrics, and independent source per mode", async () => {
  const snapshots = await database
    .select()
    .from(schema.cheerGuideSnapshot)
    .where(eq(schema.cheerGuideSnapshot.cheerGuideId, concertId));
  expect(snapshots[0]).toMatchObject({
    lyrics,
    sourceType: "OFFICIAL",
    createdByAccountId: accountId,
  });
  const [festival] = await database
    .select()
    .from(schema.cheerGuideSnapshot)
    .where(eq(schema.cheerGuideSnapshot.id, festivalSnapshotId));
  expect(festival).toMatchObject({
    sourceType: "FANDOM",
    sourceUrl: null,
    createdByAccountId: null,
  });
  for (const id of [concertId, festivalId, concertSnapshotId, concertPublicationId]) {
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  }
});

test("Domain §8.0 concurrent duplicate modes allow one winner; one legacy writer target per song", async () => {
  const [song] = await database
    .insert(schema.song)
    .values({ albumId, slug: "p07-duplicate-mode" })
    .returning();
  const results = await Promise.allSettled(
    [0, 1].map(() =>
      database.insert(schema.cheerGuide).values({ songId: song!.id, mode: "CONCERT" }),
    ),
  );
  expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
  expect(results.find(({ status }) => status === "rejected")).toMatchObject({
    reason: { cause: { code: "23505", constraint_name: "cheer_guide_song_id_mode_key" } },
  });
  await expect(
    database
      .update(schema.cheerGuide)
      .set({ legacyWriteTarget: true })
      .where(eq(schema.cheerGuide.id, festivalId)),
  ).rejects.toMatchObject({
    cause: { code: "23505", constraint_name: "cheer_guide_song_id_legacy_write_target_key" },
  });
});

test("Domain §8.0 rejects cross-guide snapshot and current publication references", async () => {
  await expect(
    database
      .insert(schema.cheerGuidePublication)
      .values({ ...publicationInput(), publicationNo: 2, snapshotId: festivalSnapshotId }),
  ).rejects.toMatchObject({
    cause: {
      code: "23503",
      constraint_name: "cheer_guide_publication_cheer_guide_id_snapshot_id_fkey",
    },
  });
  await expect(
    database
      .update(schema.cheerGuide)
      .set({ currentPublicationId: festivalPublicationId })
      .where(eq(schema.cheerGuide.id, concertId)),
  ).rejects.toMatchObject({
    cause: { code: "23503", constraint_name: "cheer_guide_id_current_publication_id_fkey" },
  });
});

test("Domain §8.0 requires official provenance, array lyrics, timing reference, and positive sequence numbers", async () => {
  const invalid: [Partial<typeof schema.cheerGuideSnapshot.$inferInsert>, string][] = [
    [{ sourceType: "OFFICIAL", sourceUrl: null }, "source_url"],
    [{ sourceType: "OFFICIAL", sourceUrl: "   " }, "source_url"],
    [{ lyrics: {} }, "lyrics"],
    [{ referenceYoutubeId: " " }, "reference_youtube_id"],
    [{ changeSummary: " " }, "change_summary"],
    [{ versionNo: 0 }, "version_no"],
  ];
  for (const [patch, field] of invalid) {
    await expect(
      database
        .insert(schema.cheerGuideSnapshot)
        .values({ ...snapshotInput(), versionNo: 2, ...patch }),
    ).rejects.toMatchObject({
      cause: { code: "23514", constraint_name: `cheer_guide_snapshot_${field}_check` },
    });
  }
  await expect(
    database.insert(schema.cheerGuideSnapshot).values(snapshotInput()),
  ).rejects.toMatchObject({
    cause: { code: "23505", constraint_name: "cheer_guide_snapshot_cheer_guide_id_version_no_key" },
  });
  await expect(
    database.insert(schema.cheerGuidePublication).values(publicationInput()),
  ).rejects.toMatchObject({
    cause: {
      code: "23505",
      constraint_name: "cheer_guide_publication_cheer_guide_id_publication_no_key",
    },
  });
  await expect(
    client`update cheer_guide set lock_version = 0 where id = ${concertId}`,
  ).rejects.toMatchObject({ code: "23514", constraint_name: "cheer_guide_lock_version_check" });
  await expect(
    client`update cheer_guide set mode = 'FAN' where id = ${festivalId}`,
  ).rejects.toMatchObject({ code: "23514", constraint_name: "cheer_guide_mode_check" });
});

test("Domain §8.0 preserves history on UPDATE, DELETE, and owner TRUNCATE including zero matched rows", async () => {
  for (const table of ["cheer_guide_snapshot", "cheer_guide_publication"]) {
    for (const statement of [
      `update ${table} set id = id`,
      `update ${table} set id = id where false`,
      `delete from ${table}`,
      `delete from ${table} where false`,
    ])
      await expect(client.unsafe(statement)).rejects.toMatchObject({ code: "55000" });
    await expect(owner.unsafe(`truncate ${table} cascade`)).rejects.toMatchObject({
      code: "55000",
    });
  }
  expect(
    await database
      .select()
      .from(schema.cheerGuidePublication)
      .where(eq(schema.cheerGuidePublication.id, concertPublicationId)),
  ).toHaveLength(1);
});

test("Domain §8.0 retains referenced account, guide, song and album; hide remains available", async () => {
  for (const [table, id] of [
    ["account", accountId],
    ["cheer_guide", concertId],
    ["song", songId],
    ["album", albumId],
  ])
    await expect(client.unsafe(`delete from ${table} where id = $1`, [id!])).rejects.toMatchObject({
      code: "23503",
    });
  await database.update(schema.song).set({ isVisible: false }).where(eq(schema.song.id, songId));
  await expect(
    database
      .select({ visible: schema.song.isVisible })
      .from(schema.song)
      .where(eq(schema.song.id, songId)),
  ).resolves.toEqual([{ visible: false }]);
});

test("Domain §8.0 inserts a separate UNPUBLISH record and rolls back a failed pointer transaction", async () => {
  await database.transaction(async (tx) => {
    const [publication] = await tx
      .insert(schema.cheerGuidePublication)
      .values({ ...publicationInput(), publicationNo: 2, action: "UNPUBLISH", reason: "공개 중단" })
      .returning();
    await tx
      .update(schema.cheerGuide)
      .set({ currentPublicationId: publication!.id, lockVersion: 2 })
      .where(eq(schema.cheerGuide.id, concertId));
  });
  const [before] = await database
    .select()
    .from(schema.cheerGuide)
    .where(eq(schema.cheerGuide.id, concertId));
  await expect(
    database.transaction(async (tx) => {
      await tx.insert(schema.cheerGuideSnapshot).values({ ...snapshotInput(), versionNo: 2 });
      await tx
        .insert(schema.cheerGuidePublication)
        .values({ ...publicationInput(), publicationNo: 3 });
      await tx
        .update(schema.cheerGuide)
        .set({ currentPublicationId: festivalPublicationId, lockVersion: 3 })
        .where(eq(schema.cheerGuide.id, concertId));
    }),
  ).rejects.toMatchObject({ cause: { code: "23503" } });
  await expect(
    database.select().from(schema.cheerGuide).where(eq(schema.cheerGuide.id, concertId)),
  ).resolves.toEqual([before]);
  await expect(
    database
      .select()
      .from(schema.cheerGuideSnapshot)
      .where(eq(schema.cheerGuideSnapshot.cheerGuideId, concertId)),
  ).resolves.toHaveLength(1);
  await expect(
    database
      .select()
      .from(schema.cheerGuidePublication)
      .where(eq(schema.cheerGuidePublication.cheerGuideId, concertId)),
  ).resolves.toHaveLength(2);
});

test("Domain §8.0 reports referenced Song/Album deletion as expected conflicts without losing rows", async () => {
  const context = draftContext();
  await expect(deleteSong(context, songId)).rejects.toMatchObject({
    code: "CONTENT_HAS_CHEER_GUIDE",
  });
  await expect(deleteAlbum(context, albumId)).rejects.toMatchObject({
    code: "CONTENT_HAS_CHEER_GUIDE",
  });
  expect(
    await database.select().from(schema.song).where(eq(schema.song.albumId, albumId)),
  ).toHaveLength(2);
  expect(
    await database.select().from(schema.album).where(eq(schema.album.id, albumId)),
  ).toHaveLength(1);
});

async function writerFixture() {
  const id = createEntityId();
  const [song] = await database
    .insert(schema.song)
    .values({
      id,
      albumId,
      title: "저장 검증",
      slug: `writer-${id}`,
      youtubeId: "timing-video",
      lyrics,
      hasOfficialCheer: true,
    })
    .returning();
  const [guide] = await database
    .insert(schema.cheerGuide)
    .values({
      songId: id,
      mode: "CONCERT",
      legacyWriteTarget: true,
    })
    .returning();
  const [snapshot] = await database
    .insert(schema.cheerGuideSnapshot)
    .values({
      ...snapshotInput(),
      cheerGuideId: guide!.id,
      sourceType: "OFFICIAL",
      sourceUrl: "https://example.invalid/official",
      guideVideoUrl: "https://youtu.be/guide",
    })
    .returning();
  const [publication] = await database
    .insert(schema.cheerGuidePublication)
    .values({
      ...publicationInput(),
      cheerGuideId: guide!.id,
      snapshotId: snapshot!.id,
    })
    .returning();
  await database
    .update(schema.cheerGuide)
    .set({ currentPublicationId: publication!.id })
    .where(eq(schema.cheerGuide.id, guide!.id));
  return {
    song: song!,
    snapshot: snapshot!,
    guideId: guide!.id,
    guideWrite: { guideId: guide!.id, lockVersion: 1 },
    context: draftContext(),
  };
}
async function writerState(fixture: Awaited<ReturnType<typeof writerFixture>>) {
  return Promise.all([
    database.select().from(schema.song).where(eq(schema.song.id, fixture.song.id)),
    database.select().from(schema.cheerGuide).where(eq(schema.cheerGuide.id, fixture.guideId)),
    database
      .select()
      .from(schema.cheerGuideSnapshot)
      .where(eq(schema.cheerGuideSnapshot.cheerGuideId, fixture.guideId)),
    database
      .select()
      .from(schema.cheerGuidePublication)
      .where(eq(schema.cheerGuidePublication.cheerGuideId, fixture.guideId)),
  ]);
}

test("Domain §8.0 saves exactly one concurrent writer, preserves source and returns the next version", async () => {
  const f = await writerFixture();
  const [otherMode] = await database
    .insert(schema.cheerGuide)
    .values({ songId: f.song.id, mode: "FESTIVAL" })
    .returning();
  const editor = await getAdminSongEditorBySlug(f.context, f.song.slug!);
  expect(editor).toMatchObject({ lyrics, guideWrite: f.guideWrite });
  const changed = [{ ...lyrics[0]!, startTime: 71.825 }];
  const outcomes = await Promise.allSettled(
    [1, 2].map(() =>
      saveSongLyrics(f.context, f.song.id, {
        lyrics: changed,
        youtubeId: f.song.youtubeId!,
        guideWrite: f.guideWrite,
      }),
    ),
  );
  expect(outcomes.filter(({ status }) => status === "fulfilled")).toEqual([
    {
      status: "fulfilled",
      value: { id: f.song.id, guideWrite: { guideId: f.guideId, lockVersion: 2 } },
    },
  ]);
  expect(outcomes.find(({ status }) => status === "rejected")).toMatchObject({
    reason: { code: "CHEER_GUIDE_CONFLICT" },
  });
  const [[shadow], [guide], snapshots, publications] = await writerState(f);
  expect(shadow!.lyrics).toEqual(changed);
  expect(guide!.lockVersion).toBe(2);
  expect(snapshots).toHaveLength(2);
  expect(snapshots.find(({ versionNo }) => versionNo === 2)).toMatchObject({
    lyrics: changed,
    sourceType: "OFFICIAL",
    sourceUrl: f.snapshot.sourceUrl,
    guideVideoUrl: f.snapshot.guideVideoUrl,
    createdByAccountId: accountId,
  });
  expect(
    await database.select().from(schema.cheerGuide).where(eq(schema.cheerGuide.id, otherMode!.id)),
  ).toEqual([otherMode]);
  expect(publications).toHaveLength(2);
  expect(publications.find(({ id }) => id === guide!.currentPublicationId)).toMatchObject({
    publicationNo: 2,
    action: "PUBLISH",
    actorAccountId: accountId,
  });
});

test("Domain §8.0 rejects old tabs, wrong guide, empty content and source/video edits without changes", async () => {
  const f = await writerFixture();
  const before = await writerState(f);
  const cases: [Partial<SaveAdminSongLyrics>, string][] = [
    [{ guideWrite: undefined }, "CHEER_GUIDE_CONFLICT"],
    [{ guideWrite: { guideId: festivalId, lockVersion: 1 } }, "CHEER_GUIDE_CONFLICT"],
    [{ lyrics: [] }, "CHEER_GUIDE_CONTENT_INVALID"],
    [{ youtubeId: "another-video" }, "CHEER_GUIDE_CHANGE_RESTRICTED"],
  ];
  for (const [patch, code] of cases) {
    await expect(
      saveSongLyrics(f.context, f.song.id, {
        lyrics,
        youtubeId: f.song.youtubeId!,
        guideWrite: f.guideWrite,
        ...patch,
      }),
    ).rejects.toMatchObject({ code });
    expect(await writerState(f)).toEqual(before);
  }
  await expect(
    editSong(f.context, f.song.id, {
      albumId,
      title: "수정",
      slug: f.song.slug,
      youtubeId: f.song.youtubeId!,
      hasOfficialCheer: false,
      isTitle: false,
      isVisible: true,
      order: 0,
    }),
  ).rejects.toMatchObject({ code: "CHEER_GUIDE_CHANGE_RESTRICTED" });
  expect(await writerState(f)).toEqual(before);
});

test("Domain §8.0 rolls back LRC history, CAS and shadow when the later slug write fails", async () => {
  const f = await writerFixture();
  const before = await writerState(f);
  const input = {
    albumId,
    title: "수정",
    slug: "changed-immutable-slug",
    youtubeId: f.song.youtubeId!,
    hasOfficialCheer: true,
    isTitle: false,
    isVisible: true,
    order: 0,
    lrcText: "[00:02.12]떼창",
    guideWrite: f.guideWrite,
  };
  await expect(editSong(f.context, f.song.id, input)).rejects.toMatchObject({
    code: "SONG_SLUG_IMMUTABLE",
  });
  expect(await writerState(f)).toEqual(before);
  await editSong(f.context, f.song.id, { ...input, slug: f.song.slug });
  const [[shadow], , snapshots] = await writerState(f);
  expect(shadow!.lyrics).toEqual([
    {
      startTime: 2.12,
      isExtra: false,
      segments: [{ text: "떼창", isCheer: false, isEcho: false }],
    },
  ]);
  expect(snapshots.find(({ versionNo }) => versionNo === 2)!.lyrics).toEqual(shadow!.lyrics);
});

test("Domain §8.0 cannot implicitly republish an unpublished guide", async () => {
  const f = await writerFixture();
  const [publication] = await database
    .insert(schema.cheerGuidePublication)
    .values({
      ...publicationInput(),
      cheerGuideId: f.guideId,
      snapshotId: f.snapshot.id,
      publicationNo: 2,
      action: "UNPUBLISH",
    })
    .returning();
  await database
    .update(schema.cheerGuide)
    .set({ currentPublicationId: publication!.id, lockVersion: 2 })
    .where(eq(schema.cheerGuide.id, f.guideId));
  const before = await writerState(f);
  await expect(
    saveSongLyrics(f.context, f.song.id, {
      lyrics,
      youtubeId: f.song.youtubeId!,
      guideWrite: { guideId: f.guideId, lockVersion: 2 },
    }),
  ).rejects.toMatchObject({ code: "CHEER_GUIDE_CHANGE_RESTRICTED" });
  expect(await writerState(f)).toEqual(before);
});

async function importFixture() {
  const [row] = await database
    .insert(schema.song)
    .values({
      id: createEntityId(),
      albumId,
      title: "이관 검증",
      slug: `import-${createEntityId()}`,
      youtubeId: "timing-video",
      lyrics,
      hasOfficialCheer: null,
    })
    .returning();
  return {
    row: row!,
    context: draftContext(),
    batch: { batchId: createEntityId() },
    entry: {
      songId: row!.id,
      guideId: createEntityId(),
      snapshotId: createEntityId(),
      publicationId: createEntityId(),
      sourceFingerprint: legacyGuideSourceFingerprint(row!),
      referenceYoutubeId: row!.youtubeId!,
      mode: "CONCERT" as const,
      legacyWriteTarget: true as const,
      sourceType: "FANDOM" as const,
      sourceUrl: null,
      guideVideoUrl: null,
      description: null,
    },
  };
}

function transferEvents(batchId: string) {
  const table = schema.consoleAuditEvent;
  return database
    .select()
    .from(table)
    .where(sql`${table.details}->>'batchId' = ${batchId}`);
}

test("Domain §8.0 imports reviewed source once, preserves original JSON and never invents authors", async () => {
  const f = await importFixture();
  const plan = await planLegacyGuideImport(f.context);
  expect(plan.entries.every(({ mode, sourceType }) => mode === null && sourceType === null)).toBe(
    true,
  );
  expect(plan.entries.find(({ songId }) => songId === f.row.id)).toMatchObject({
    sourceFingerprint: f.entry.sourceFingerprint,
  });
  await expect(importLegacyGuide(f.context, f.entry)).resolves.toMatchObject({ status: "ready" });
  expect(
    await database.$count(
      schema.consoleAuditEvent,
      sql`${schema.consoleAuditEvent.details}->>'jobId' = ${f.entry.publicationId}`,
    ),
  ).toBe(0);
  expect(
    await database.select().from(schema.cheerGuide).where(eq(schema.cheerGuide.songId, f.row.id)),
  ).toHaveLength(0);
  await expect(importLegacyGuide(f.context, f.entry, f.batch)).resolves.toMatchObject({
    status: "imported",
  });
  await expect(importLegacyGuide(f.context, f.entry, f.batch)).resolves.toMatchObject({
    status: "unchanged",
  });
  const [snapshot] = await database
    .select()
    .from(schema.cheerGuideSnapshot)
    .where(eq(schema.cheerGuideSnapshot.cheerGuideId, f.entry.guideId));
  expect(snapshot).toMatchObject({
    id: f.entry.snapshotId,
    lyrics,
    sourceType: "FANDOM",
    createdByAccountId: null,
  });
  expect(await database.select().from(schema.song).where(eq(schema.song.id, f.row.id))).toEqual([
    f.row,
  ]);
  const publications = await database
    .select()
    .from(schema.cheerGuidePublication)
    .where(eq(schema.cheerGuidePublication.cheerGuideId, f.entry.guideId));
  expect(publications).toHaveLength(1);
  expect(publications[0]).toMatchObject({
    id: f.entry.publicationId,
    actorAccountId: accountId,
    snapshotId: f.entry.snapshotId,
  });
  const events = await transferEvents(f.batch.batchId);
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({
    organizationId: null,
    action: auditAction.guidesTransferred,
    channel: "host",
    actorId: null,
    operatorUid: process.getuid?.(),
    outcome: "success",
  });
  expect(events[0]!.details).toEqual({ ...f.batch, jobId: f.entry.publicationId, count: 1 });
  await saveSongLyrics(f.context, f.row.id, {
    lyrics,
    youtubeId: f.row.youtubeId!,
    guideWrite: { guideId: f.entry.guideId, lockVersion: 1 },
  });
  // Even a content-identical later save is an advanced history, not the original import.
  await expect(importLegacyGuide(f.context, f.entry, f.batch)).rejects.toMatchObject({
    code: "CHEER_GUIDE_IMPORT_CONFLICT",
  });
  expect(await transferEvents(f.batch.batchId)).toEqual(events);
  expect(
    await database
      .select()
      .from(schema.cheerGuideSnapshot)
      .where(eq(schema.cheerGuideSnapshot.cheerGuideId, f.entry.guideId)),
  ).toHaveLength(2);
});

test("이관 감사 실패는 해당 곡만 되돌리고 재시도 시 이미 처리한 곡을 중복 기록하지 않는다", async () => {
  const first = await importFixture();
  const second = await importFixture();
  const { batch, context } = first;
  await importLegacyGuide(context, first.entry, batch);
  const failure = new Error("audit failed");
  const insert = vi.spyOn(audit, "insertConsoleAudit").mockRejectedValueOnce(failure);
  try {
    await expect(importLegacyGuide(context, second.entry, batch)).rejects.toBe(failure);
  } finally {
    insert.mockRestore();
  }
  expect(await transferEvents(batch.batchId)).toHaveLength(1);
  expect(
    await database.$count(schema.cheerGuide, eq(schema.cheerGuide.id, second.entry.guideId)),
  ).toBe(0);
  await expect(importLegacyGuide(context, first.entry, batch)).resolves.toMatchObject({
    status: "unchanged",
  });
  await importLegacyGuide(context, second.entry, batch);
  const events = await transferEvents(batch.batchId);
  expect(events.map(({ details }) => details)).toEqual(
    expect.arrayContaining(
      [first, second].map(({ entry }) => ({ ...batch, jobId: entry.publicationId, count: 1 })),
    ),
  );
  expect(events).toHaveLength(2);
});

test("Domain §8.0 serializes import with a pre-import legacy writer without losing either input", async () => {
  const f = await importFixture();
  const changed = [{ ...lyrics[0]!, startTime: 70 }];
  const outcomes = await Promise.allSettled([
    importLegacyGuide(f.context, f.entry, f.batch),
    saveSongLyrics(f.context, f.row.id, { lyrics: changed, youtubeId: f.row.youtubeId! }),
  ]);
  expect(outcomes.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
  const [shadow] = await database.select().from(schema.song).where(eq(schema.song.id, f.row.id));
  const guides = await database
    .select()
    .from(schema.cheerGuide)
    .where(eq(schema.cheerGuide.songId, f.row.id));
  if (outcomes[0]!.status === "fulfilled") {
    expect(outcomes[1]).toMatchObject({ reason: { code: "CHEER_GUIDE_CONFLICT" } });
    expect(shadow!.lyrics).toEqual(lyrics);
    expect(guides).toHaveLength(1);
    const [snapshot] = await database
      .select()
      .from(schema.cheerGuideSnapshot)
      .where(eq(schema.cheerGuideSnapshot.id, f.entry.snapshotId));
    expect(snapshot!.lyrics).toEqual(lyrics);
  } else {
    expect(outcomes[0]).toMatchObject({ reason: { code: "CHEER_GUIDE_IMPORT_CONFLICT" } });
    expect(shadow!.lyrics).toEqual(changed);
    expect(guides).toHaveLength(0);
  }
});

test("Domain §8.0 rejects changed source fingerprints and conflicting mapping IDs without partial history", async () => {
  const f = await importFixture();
  await database
    .update(schema.song)
    .set({ youtubeId: "changed" })
    .where(eq(schema.song.id, f.row.id));
  await expect(importLegacyGuide(f.context, f.entry, f.batch)).rejects.toMatchObject({
    code: "CHEER_GUIDE_IMPORT_CONFLICT",
  });
  expect(
    await database.select().from(schema.cheerGuide).where(eq(schema.cheerGuide.songId, f.row.id)),
  ).toHaveLength(0);
  await database
    .update(schema.song)
    .set({ youtubeId: f.row.youtubeId })
    .where(eq(schema.song.id, f.row.id));
  await importLegacyGuide(f.context, f.entry, f.batch);
  await expect(
    importLegacyGuide(f.context, { ...f.entry, snapshotId: createEntityId() }, f.batch),
  ).rejects.toMatchObject({ code: "CHEER_GUIDE_IMPORT_CONFLICT" });
  expect(
    await database
      .select()
      .from(schema.cheerGuideSnapshot)
      .where(eq(schema.cheerGuideSnapshot.cheerGuideId, f.entry.guideId)),
  ).toHaveLength(1);
});

test("관리자 UUID 조회는 숨김·null slug와 두 모드 정보를 한 쿼리로 읽고 내용 이력을 노출하지 않는다", async () => {
  const f = await importFixture();
  await importLegacyGuide(f.context, f.entry, f.batch);
  const [festival] = await database
    .insert(schema.cheerGuide)
    .values({ songId: f.row.id, mode: "FESTIVAL" })
    .returning();
  await database
    .update(schema.song)
    .set({ slug: null, isVisible: false })
    .where(eq(schema.song.id, f.row.id));
  try {
    observedQueries.length = 0;
    const information = await getAdminSongInformation(f.context, f.row.id);
    expect(observedQueries).toHaveLength(1);
    expect(information).toMatchObject({
      id: f.row.id,
      slug: null,
      isVisible: false,
      hasLyrics: true,
      guideWrite: { guideId: f.entry.guideId, lockVersion: 1 },
      cheerGuides: [
        {
          id: f.entry.guideId,
          mode: "CONCERT",
          currentPublication: { action: "PUBLISH", sourceType: "FANDOM" },
        },
        { id: festival!.id, mode: "FESTIVAL", currentPublication: null },
      ],
    });
    expect(information).not.toHaveProperty("lyrics");
    expect(information.cheerGuides[0]).not.toHaveProperty("legacyWriteTarget");
  } finally {
    await database
      .update(schema.song)
      .set({ slug: f.row.slug, isVisible: f.row.isVisible })
      .where(eq(schema.song.id, f.row.id));
  }
});

test("관리자 응원법 목록은 모드별로 조회하고 숨김 곡과 공개 이력 없는 Guide도 보존한다", async () => {
  const f = await importFixture();
  await importLegacyGuide(f.context, f.entry, f.batch);
  const [festival] = await database
    .insert(schema.cheerGuide)
    .values({ songId: f.row.id, mode: "FESTIVAL" })
    .returning();
  await database.update(schema.song).set({ isVisible: false }).where(eq(schema.song.id, f.row.id));
  observedQueries.length = 0;
  const list = await listAdminCheerGuides(f.context);
  expect(observedQueries).toHaveLength(1);
  const guides = list.items.filter((guide) => guide.song.id === f.row.id);
  expect(guides).toHaveLength(2);
  expect(guides.find((guide) => guide.id === f.entry.guideId)).toMatchObject({
    mode: "CONCERT",
    currentPublication: { action: "PUBLISH", sourceType: "FANDOM" },
    editorAvailable: true,
  });
  expect(guides.find((guide) => guide.id === festival!.id)).toMatchObject({
    mode: "FESTIVAL",
    currentPublication: null,
    editorAvailable: false,
  });
  expect(guides[0]).not.toHaveProperty("lyrics");
  expect(guides[0]).not.toHaveProperty("legacyWriteTarget");
});

test("Domain §8.0 serves current published modes in default order without internal history fields", async () => {
  const f = await importFixture();
  await importLegacyGuide(f.context, f.entry, f.batch);
  const [festival] = await database
    .insert(schema.cheerGuide)
    .values({ songId: f.row.id, mode: "FESTIVAL" })
    .returning();
  const festivalLyrics = [
    { ...lyrics[0]!, startTime: 74, segments: [{ text: "떼창", isCheer: true, isEcho: false }] },
  ];
  const [snapshot] = await database
    .insert(schema.cheerGuideSnapshot)
    .values({
      ...snapshotInput(),
      cheerGuideId: festival!.id,
      sourceType: "OFFICIAL",
      sourceUrl: "https://example.invalid/official",
      lyrics: festivalLyrics,
    })
    .returning();
  const [publication] = await database
    .insert(schema.cheerGuidePublication)
    .values({
      ...publicationInput(),
      cheerGuideId: festival!.id,
      snapshotId: snapshot!.id,
    })
    .returning();
  await database
    .update(schema.cheerGuide)
    .set({ currentPublicationId: publication!.id })
    .where(eq(schema.cheerGuide.id, festival!.id));
  observedQueries.length = 0;
  const result = await getSongDetailBySlug(f.row.slug!);
  expect(observedQueries).toHaveLength(1);
  expect(result).toMatchObject({
    lyrics,
    hasOfficialCheer: false,
    cheerGuides: [
      { id: f.entry.guideId, mode: "CONCERT", sourceType: "FANDOM", lyrics },
      { id: festival!.id, mode: "FESTIVAL", sourceType: "OFFICIAL", lyrics: festivalLyrics },
    ],
  });
  for (const guide of result!.cheerGuides!)
    expect(Object.keys(guide).sort()).toEqual([
      "description",
      "guideVideoUrl",
      "id",
      "lyrics",
      "mode",
      "sourceType",
      "sourceUrl",
    ]);
  for (const [guideId, snapshotId, expected] of [
    [f.entry.guideId, f.entry.snapshotId, [festivalLyrics, true]],
    [festival!.id, snapshot!.id, [[], false]],
  ] as const) {
    const [unpublish] = await database
      .insert(schema.cheerGuidePublication)
      .values({
        ...publicationInput(),
        cheerGuideId: guideId,
        snapshotId,
        publicationNo: 2,
        action: "UNPUBLISH",
      })
      .returning();
    await database
      .update(schema.cheerGuide)
      .set({ currentPublicationId: unpublish!.id })
      .where(eq(schema.cheerGuide.id, guideId));
    const current = await getSongDetailBySlug(f.row.slug!);
    expect(current!.lyrics).toEqual(expected[0]);
    expect(current!.hasOfficialCheer).toBe(expected[1]);
    const album = await getAlbumDetailBySlug("p07-constraints");
    expect(album!.songs.find(({ id }) => id === f.row.id)!.hasOfficialCheer).toBe(expected[1]);
  }
  expect((await getSongDetailBySlug(f.row.slug!))!.cheerGuides).toEqual([]);
  // Both shadow lyrics and the original publication still exist, and must stay hidden.
  expect(
    (await database.select().from(schema.song).where(eq(schema.song.id, f.row.id)))[0]!.lyrics,
  ).toEqual(lyrics);
});

test("Domain §8.0 keeps legacy reads only before publication history and applies visibility/reference checks", async () => {
  const f = await importFixture();
  expect(await getSongDetailBySlug(f.row.slug!)).toMatchObject({ lyrics });
  await importLegacyGuide(f.context, f.entry, f.batch);
  await database
    .update(schema.song)
    .set({ youtubeId: "different-reference" })
    .where(eq(schema.song.id, f.row.id));
  expect(await getSongDetailBySlug(f.row.slug!)).toMatchObject({
    lyrics: [],
    cheerGuides: [],
    hasOfficialCheer: false,
  });
  await database.update(schema.song).set({ isVisible: false }).where(eq(schema.song.id, f.row.id));
  expect(await getSongDetailBySlug(f.row.slug!)).toBeUndefined();
  await database
    .update(schema.song)
    .set({ isVisible: true, youtubeId: f.row.youtubeId })
    .where(eq(schema.song.id, f.row.id));
  await database.update(schema.album).set({ isVisible: false }).where(eq(schema.album.id, albumId));
  try {
    expect(await getSongDetailBySlug(f.row.slug!)).toBeUndefined();
  } finally {
    await database
      .update(schema.album)
      .set({ isVisible: true })
      .where(eq(schema.album.id, albumId));
  }
});

test("이력 없는 Guide만 삭제하며 snapshot만 있거나 공개를 중단한 이력도 보존한다", async () => {
  const f = await importFixture();
  await importLegacyGuide(f.context, f.entry, f.batch);
  const [empty] = await database
    .insert(schema.cheerGuide)
    .values({ songId: f.row.id, mode: "FESTIVAL" })
    .returning();
  const before = await listAdminCheerGuides(f.context);
  expect(before.items.find((g) => g.id === empty!.id)?.deletable).toBe(true);
  expect(before.items.find((g) => g.id === f.entry.guideId)?.deletable).toBe(false);
  const failure = new Error("audit failed");
  const insert = vi.spyOn(audit, "insertConsoleAudit").mockRejectedValueOnce(failure);
  try {
    await expect(deleteEmptyCheerGuide(f.context, empty!.id)).rejects.toBe(failure);
  } finally {
    insert.mockRestore();
  }
  await deleteEmptyCheerGuide(f.context, empty!.id);
  await expect(deleteEmptyCheerGuide(f.context, empty!.id)).rejects.toMatchObject({
    code: "CHEER_GUIDE_NOT_FOUND",
  });
  const [draft] = await database
    .insert(schema.cheerGuide)
    .values({ songId: f.row.id, mode: "FESTIVAL" })
    .returning();
  await database.insert(schema.cheerGuideSnapshot).values({
    cheerGuideId: draft!.id,
    versionNo: 1,
    lyrics,
    referenceYoutubeId: f.row.youtubeId!,
    sourceType: "FANDOM",
    changeSummary: "삭제 보호 검증",
  });
  expect(
    (await listAdminCheerGuides(f.context)).items.find((g) => g.id === draft!.id)?.deletable,
  ).toBe(false);
  await expect(deleteEmptyCheerGuide(f.context, draft!.id)).rejects.toMatchObject({
    code: "CHEER_GUIDE_HAS_HISTORY",
  });
  await expect(deleteEmptyCheerGuide(f.context, f.entry.guideId)).rejects.toMatchObject({
    code: "CHEER_GUIDE_HAS_HISTORY",
  });
  const events = await database
    .select()
    .from(schema.consoleAuditEvent)
    .where(eq(schema.consoleAuditEvent.organizationId, f.context.organizationId));
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({ action: auditAction.emptyGuideDeleted, actorId: accountId });
  expect(events[0]!.details).toEqual({ guideId: empty!.id, songId: f.row.id });
  const [unpublished] = await database
    .insert(schema.cheerGuidePublication)
    .values({
      ...publicationInput(),
      cheerGuideId: f.entry.guideId,
      snapshotId: f.entry.snapshotId,
      publicationNo: 2,
      action: "UNPUBLISH",
    })
    .returning();
  await database
    .update(schema.cheerGuide)
    .set({ currentPublicationId: unpublished!.id })
    .where(eq(schema.cheerGuide.id, f.entry.guideId));
  await expect(deleteEmptyCheerGuide(f.context, f.entry.guideId)).rejects.toMatchObject({
    code: "CHEER_GUIDE_HAS_HISTORY",
  });
  expect(
    await database
      .select()
      .from(schema.cheerGuideSnapshot)
      .where(eq(schema.cheerGuideSnapshot.cheerGuideId, draft!.id)),
  ).toHaveLength(1);
});

test("삭제 검사와 경합해 먼저 저장 중인 snapshot도 FK로 보호한다", async () => {
  const f = await importFixture();
  const [guide] = await database
    .insert(schema.cheerGuide)
    .values({ songId: f.row.id, mode: "FESTIVAL" })
    .returning();
  let inserted!: () => void;
  let commit!: () => void;
  const ready = new Promise<void>((resolve) => {
    inserted = resolve;
  });
  const gate = new Promise<void>((resolve) => {
    commit = resolve;
  });
  const writer = database.transaction(async (transaction) => {
    await transaction.insert(schema.cheerGuideSnapshot).values({
      cheerGuideId: guide!.id,
      versionNo: 1,
      lyrics,
      referenceYoutubeId: f.row.youtubeId!,
      sourceType: "FANDOM",
      changeSummary: "동시 삭제 보호",
    });
    inserted();
    await gate;
  });
  await Promise.race([ready, writer]);
  const deletion = expect(deleteEmptyCheerGuide(f.context, guide!.id)).rejects.toMatchObject({
    code: "CHEER_GUIDE_HAS_HISTORY",
  });
  try {
    await vi.waitFor(async () => {
      const [state] =
        await owner`select count(*)::int as count from pg_stat_activity where datname = current_database() and query like 'delete from "cheer_guide"%' and wait_event_type = 'Lock'`;
      expect(state!.count).toBeGreaterThan(0);
    });
  } finally {
    commit();
    await writer;
    await deletion;
  }
  expect(
    await database
      .select()
      .from(schema.cheerGuideSnapshot)
      .where(eq(schema.cheerGuideSnapshot.cheerGuideId, guide!.id)),
  ).toHaveLength(1);
});

async function newDraftSong() {
  const [row] = await database
    .insert(schema.song)
    .values({
      albumId,
      slug: `draft-${createEntityId()}`,
      title: "비공개 추가 테스트",
      youtubeId: "draft-reference",
      lyrics,
    })
    .returning();
  return row!;
}
function draftContext() {
  return {
    user: { id: accountId },
    organizationId: createEntityId(),
    ability: buildAbility({ accountId, role: "ADMIN" }),
  };
}
const draftInput = (id: string) => ({
  songId: id,
  mode: "CONCERT" as const,
  sourceType: "FANDOM" as const,
  sourceUrl: null,
  guideVideoUrl: null,
  description: "비공개 설명",
});

test("P11 추가는 첫 snapshot만 저장하고 공개·기존 writer와 연결하지 않는다", async () => {
  const source = await newDraftSong();
  const before = await getSongDetailBySlug(source.slug!);
  const created = await createAdminCheerGuide(draftContext(), draftInput(source.id));
  const [guide] = await database
    .select()
    .from(schema.cheerGuide)
    .where(eq(schema.cheerGuide.id, created.id));
  expect(guide).toMatchObject({
    legacyWriteTarget: false,
    currentPublicationId: null,
    lockVersion: 1,
  });
  const snapshots = await database
    .select()
    .from(schema.cheerGuideSnapshot)
    .where(eq(schema.cheerGuideSnapshot.cheerGuideId, created.id));
  expect(snapshots).toHaveLength(1);
  expect(snapshots[0]).toMatchObject({
    lyrics,
    referenceYoutubeId: source.youtubeId,
    sourceType: "FANDOM",
    description: "비공개 설명",
    createdByAccountId: accountId,
  });
  expect(
    await database
      .select()
      .from(schema.cheerGuidePublication)
      .where(eq(schema.cheerGuidePublication.cheerGuideId, created.id)),
  ).toHaveLength(0);
  expect(await getSongDetailBySlug(source.slug!)).toEqual(before);
  await expect(
    saveSongLyrics(draftContext(), source.id, {
      lyrics,
      youtubeId: source.youtubeId!,
      guideWrite: { guideId: created.id, lockVersion: 1 },
    }),
  ).rejects.toMatchObject({ code: "CHEER_GUIDE_CONFLICT" });
  await expect(deleteEmptyCheerGuide(draftContext(), created.id)).rejects.toMatchObject({
    code: "CHEER_GUIDE_HAS_HISTORY",
  });
});

test("P11 동시 추가는 하나만 성공하고 다른 모드는 독립한다", async () => {
  const source = await newDraftSong();
  const input = draftInput(source.id);
  const results = await Promise.allSettled([
    createAdminCheerGuide(draftContext(), input),
    createAdminCheerGuide(draftContext(), input),
  ]);
  expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
  expect(results.find(({ status }) => status === "rejected")).toMatchObject({
    reason: { code: "CHEER_GUIDE_ALREADY_EXISTS" },
  });
  await createAdminCheerGuide(draftContext(), { ...input, mode: "FESTIVAL" });
  expect(
    await database.select().from(schema.cheerGuide).where(eq(schema.cheerGuide.songId, source.id)),
  ).toHaveLength(2);
});

test("P11 snapshot 실패 시 Guide 삽입도 rollback한다", async () => {
  const source = await newDraftSong();
  await expect(
    createAdminCheerGuide(
      { ...draftContext(), user: { id: createEntityId() } },
      draftInput(source.id),
    ),
  ).rejects.toBeTruthy();
  expect(
    await database.select().from(schema.cheerGuide).where(eq(schema.cheerGuide.songId, source.id)),
  ).toHaveLength(0);
});

test("작업본 포인터는 같은 Guide의 snapshot만 참조한다", async () => {
  const f = await importFixture();
  await importLegacyGuide(f.context, f.entry, f.batch);
  const [before] = await database
    .select()
    .from(schema.cheerGuide)
    .where(eq(schema.cheerGuide.id, f.entry.guideId));
  await expect(
    database
      .update(schema.cheerGuide)
      .set({ workingSnapshotId: festivalSnapshotId })
      .where(eq(schema.cheerGuide.id, f.entry.guideId)),
  ).rejects.toMatchObject({
    cause: { code: "23503", constraint_name: "cheer_guide_id_working_snapshot_id_fkey" },
  });
  expect(
    await database
      .select()
      .from(schema.cheerGuide)
      .where(eq(schema.cheerGuide.id, f.entry.guideId)),
  ).toEqual([before]);
});
test("별도 작업본은 호환 writer의 즉시 공개 저장에서 보호한다", async () => {
  const f = await importFixture();
  await importLegacyGuide(f.context, f.entry, f.batch);
  const before = await getSongDetailBySlug(f.row.slug!);
  const [draft] = await database
    .insert(schema.cheerGuideSnapshot)
    .values({
      cheerGuideId: f.entry.guideId,
      versionNo: 2,
      lyrics: [],
      referenceYoutubeId: f.row.youtubeId!,
      sourceType: "FANDOM",
      changeSummary: "비공개 작업본",
    })
    .returning();
  await database
    .update(schema.cheerGuide)
    .set({ workingSnapshotId: draft!.id })
    .where(eq(schema.cheerGuide.id, f.entry.guideId));
  await expect(
    saveSongLyrics(f.context, f.row.id, {
      lyrics,
      youtubeId: f.row.youtubeId!,
      guideWrite: { guideId: f.entry.guideId, lockVersion: 1 },
    }),
  ).rejects.toMatchObject({ code: "CHEER_GUIDE_DRAFT_PENDING" });
  expect(await getSongDetailBySlug(f.row.slug!)).toEqual(before);
  const [guide] = await database
    .select()
    .from(schema.cheerGuide)
    .where(eq(schema.cheerGuide.id, f.entry.guideId));
  expect(guide!.workingSnapshotId).toBe(draft!.id);
  expect(
    await database
      .select()
      .from(schema.cheerGuideSnapshot)
      .where(eq(schema.cheerGuideSnapshot.cheerGuideId, f.entry.guideId)),
  ).toHaveLength(2);
});

test("독립 작업본은 Guide ID별로 읽고 저장하며 다른 모드·공개본·Song을 보존한다", async () => {
  const f = await importFixture();
  await importLegacyGuide(f.context, f.entry, f.batch);
  const festival = await createAdminCheerGuide(f.context, {
    ...draftInput(f.row.id),
    mode: "FESTIVAL",
  });
  const originalPublic = await getSongDetailBySlug(f.row.slug!);
  const other = await getAdminCheerGuideEditor(f.context, festival.id);
  const first = await getAdminCheerGuideEditor(f.context, f.entry.guideId);
  const saved = await saveAdminCheerGuideDraft(f.context, first.id, {
    expectedLockVersion: first.lockVersion,
    lyrics: [],
  });
  expect(saved.lockVersion).toBe(first.lockVersion + 1);
  expect((await getAdminCheerGuideEditor(f.context, first.id)).lyrics).toEqual([]);
  expect(await getAdminCheerGuideEditor(f.context, festival.id)).toEqual(other);
  expect(await getSongDetailBySlug(f.row.slug!)).toEqual(originalPublic);
  expect(
    (await database.select().from(schema.song).where(eq(schema.song.id, f.row.id)))[0],
  ).toEqual(f.row);
  await expect(
    saveAdminCheerGuideDraft(f.context, first.id, {
      expectedLockVersion: first.lockVersion,
      lyrics,
    }),
  ).rejects.toMatchObject({ code: "CHEER_GUIDE_CONFLICT" });
  expect((await getAdminCheerGuideEditor(f.context, first.id)).lockVersion).toBe(saved.lockVersion);
  // 생성·작업본 저장은 기존 snapshot에만 남는다. 최초 공개 이후 추가 공개나 중복 감사는 없다.
  const snapshots = await database
    .select({
      version: schema.cheerGuideSnapshot.versionNo,
      author: schema.cheerGuideSnapshot.createdByAccountId,
    })
    .from(schema.cheerGuideSnapshot)
    .where(eq(schema.cheerGuideSnapshot.cheerGuideId, first.id))
    .orderBy(schema.cheerGuideSnapshot.versionNo);
  expect(snapshots).toEqual([
    { version: 1, author: null },
    { version: 2, author: accountId },
  ]);
  expect(
    await database.$count(
      schema.cheerGuidePublication,
      eq(schema.cheerGuidePublication.cheerGuideId, first.id),
    ),
  ).toBe(1);
  expect(
    await database.$count(
      schema.consoleAuditEvent,
      eq(schema.consoleAuditEvent.organizationId, f.context.organizationId),
    ),
  ).toBe(0);
});
test("독립 작업본 동시 저장은 하나만 성공하고 snapshot 실패는 CAS·포인터도 rollback한다", async () => {
  const source = await newDraftSong();
  const guide = await createAdminCheerGuide(draftContext(), draftInput(source.id));
  const first = await getAdminCheerGuideEditor(draftContext(), guide.id);
  const input = { expectedLockVersion: first.lockVersion, lyrics: [] };
  const outcomes = await Promise.allSettled([
    saveAdminCheerGuideDraft(draftContext(), guide.id, input),
    saveAdminCheerGuideDraft(draftContext(), guide.id, input),
  ]);
  expect(outcomes.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(outcomes.find((r) => r.status === "rejected")).toMatchObject({
    reason: { code: "CHEER_GUIDE_CONFLICT" },
  });
  const before = await getAdminCheerGuideEditor(draftContext(), guide.id);
  await expect(
    saveAdminCheerGuideDraft({ ...draftContext(), user: { id: createEntityId() } }, guide.id, {
      ...input,
      expectedLockVersion: before.lockVersion,
    }),
  ).rejects.toBeTruthy();
  expect(await getAdminCheerGuideEditor(draftContext(), guide.id)).toEqual(before);
});
test("독립 편집도 인증·인가를 요구하며 이력 없는 Guide는 편집할 수 없다", async () => {
  const id = createEntityId();
  await expect(getAdminCheerGuideEditor({ user: null } as never, id)).rejects.toMatchObject({
    code: "UNAUTHENTICATED",
  });
  const denied = { user: { id: accountId }, ability: buildAbility({ accountId, role: "USER" }) };
  await expect(
    saveAdminCheerGuideDraft(denied, id, { expectedLockVersion: 1, lyrics: [] }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  const source = await newDraftSong();
  const [empty] = await database
    .insert(schema.cheerGuide)
    .values({ songId: source.id, mode: "CONCERT" })
    .returning();
  await expect(getAdminCheerGuideEditor(draftContext(), empty!.id)).rejects.toMatchObject({
    code: "CHEER_GUIDE_NOT_FOUND",
  });
});
