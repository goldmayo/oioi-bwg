import "server-only";

import { and, asc, count, countDistinct, eq, inArray, isNull, or } from "drizzle-orm";

import type { DbExecutor } from "../db";
import { isPostgresForeignKeyViolation, isPostgresUniqueViolation } from "../db/postgres-error";
import {
  album,
  cheerGuide,
  type InsertSongRow,
  song,
  waveform,
  waveformJob,
  waveformJobRequester,
} from "../db/schema";

import {
  guideHasHistory,
  publicGuideDetailSelection,
  publicGuideSummarySelection,
} from "./cheer-guide-repository";
import { SongSlugConflictError, CheerGuideReferenceError } from "./repository-error";

type SongUpdateRow = Partial<Omit<InsertSongRow, "slug">>;

export function findAdminSongInformationById(executor: DbExecutor, id: string) {
  return executor.query.song.findFirst({
    where: (table, { eq: equals }) => equals(table.id, id),
    columns: {
      id: true,
      albumId: true,
      title: true,
      slug: true,
      youtubeId: true,
      hasOfficialCheer: true,
      isTitle: true,
      isVisible: true,
      order: true,
      updatedAt: true,
      lyrics: true,
    },
    with: {
      album: { columns: { name: true } },
      cheerGuides: {
        columns: { id: true, mode: true, legacyWriteTarget: true, lockVersion: true },
        extras: (guide) => ({ hasHistory: guideHasHistory(guide.id).as("has_history") }),
        orderBy: (table, { asc: ascending }) => [ascending(table.mode)],
        with: {
          currentPublication: {
            columns: { action: true },
            with: { snapshot: { columns: { sourceType: true } } },
          },
        },
      },
    },
  });
}

export function findSongBySlug(executor: DbExecutor, slug: string) {
  return executor.query.song.findFirst({
    where: (table, { and, eq: equals }) =>
      and(equals(table.slug, slug), equals(table.isVisible, true)),
    with: {
      cheerGuides: publicGuideDetailSelection,
      album: { with: { songs: { with: { cheerGuides: publicGuideSummarySelection } } } },
    },
  });
}

export async function findAdminSongBySlug(executor: DbExecutor, slug: string) {
  const [row] = await executor
    .select({
      id: song.id,
      title: song.title,
      albumName: album.name,
      youtubeId: song.youtubeId,
      lyrics: song.lyrics,
      guideId: cheerGuide.id,
      guideLockVersion: cheerGuide.lockVersion,
    })
    .from(song)
    .innerJoin(album, eq(album.id, song.albumId))
    .leftJoin(
      cheerGuide,
      and(eq(cheerGuide.songId, song.id), eq(cheerGuide.legacyWriteTarget, true)),
    )
    .where(eq(song.slug, slug))
    .limit(1);
  return row;
}

export function findSongSlugById(executor: DbExecutor, id: string) {
  return executor.query.song.findFirst({
    where: (table, { eq: equals }) => equals(table.id, id),
    columns: { id: true, slug: true },
  });
}

export function findVisibleSongs(executor: DbExecutor) {
  return executor.query.song.findMany({
    where: (table, { eq: equals }) => equals(table.isVisible, true),
    columns: {
      id: true,
      title: true,
      youtubeId: true,
      slug: true,
      albumId: true,
      order: true,
      updatedAt: true,
      hasOfficialCheer: true,
      isTitle: true,
      isVisible: true,
    },
    with: { album: { columns: { isVisible: true } } },
    orderBy: (table, { asc }) => [asc(table.order)],
  });
}

export function findSongsWithAlbum(executor: DbExecutor) {
  return executor
    .select({
      id: song.id,
      title: song.title,
      slug: song.slug,
      albumId: song.albumId,
      order: song.order,
      youtubeId: song.youtubeId,
      updatedAt: song.updatedAt,
      hasOfficialCheer: song.hasOfficialCheer,
      isTitle: song.isTitle,
      isVisible: song.isVisible,
      album: { name: album.name },
      guideId: cheerGuide.id,
      guideLockVersion: cheerGuide.lockVersion,
    })
    .from(song)
    .innerJoin(album, eq(album.id, song.albumId))
    .leftJoin(
      cheerGuide,
      and(eq(cheerGuide.songId, song.id), eq(cheerGuide.legacyWriteTarget, true)),
    )
    .orderBy(asc(album.releaseDate), asc(album.slug), asc(song.order), asc(song.slug));
}

export async function insertSong(executor: DbExecutor, data: InsertSongRow) {
  try {
    return await executor.insert(song).values(data).returning({ id: song.id });
  } catch (error) {
    if (isPostgresUniqueViolation(error, "song_slug_key")) {
      throw new SongSlugConflictError();
    }
    throw error;
  }
}

export function updateSong(executor: DbExecutor, id: string, data: SongUpdateRow) {
  return executor.update(song).set(data).where(eq(song.id, id)).returning({ id: song.id });
}

export async function updateSongWithSlugPolicy(
  executor: DbExecutor,
  id: string,
  slug: string | null,
  data: SongUpdateRow,
) {
  const slugCanBeSet =
    slug === null ? isNull(song.slug) : or(isNull(song.slug), eq(song.slug, slug));

  try {
    return await executor
      .update(song)
      .set({ ...data, slug })
      .where(and(eq(song.id, id), slugCanBeSet))
      .returning({ id: song.id });
  } catch (error) {
    if (isPostgresUniqueViolation(error, "song_slug_key")) {
      throw new SongSlugConflictError();
    }
    throw error;
  }
}

/** 앨범 삭제 시 부모를 먼저 잠근다. 파형 쓰기도 곡을 먼저 잠그므로 그 뒤의 별도 조회에서 건수를 확정한다. */
export async function lockSongDeletionImpact(
  executor: DbExecutor,
  target: { albumId: string } | { songId: string },
) {
  const where = "albumId" in target ? eq(song.albumId, target.albumId) : eq(song.id, target.songId);
  const songs = await executor
    .select({ id: song.id })
    .from(song)
    .where(where)
    .orderBy(asc(song.id))
    .for("update");
  const [impact] = await executor
    .select({
      waveformCount: countDistinct(waveform.id),
      waveformJobCount: countDistinct(waveformJob.id),
      waveformRequesterCount: count(waveformJobRequester.jobId),
    })
    .from(song)
    .leftJoin(waveform, eq(waveform.songId, song.id))
    .leftJoin(waveformJob, eq(waveformJob.songId, song.id))
    .leftJoin(waveformJobRequester, eq(waveformJobRequester.jobId, waveformJob.id))
    .where(where);
  return { songCount: songs.length, waveforms: impact! };
}

export async function removeSong(executor: DbExecutor, id: string) {
  try {
    return await executor
      .delete(song)
      .where(eq(song.id, id))
      .returning({ id: song.id, albumId: song.albumId });
  } catch (error) {
    if (isPostgresForeignKeyViolation(error, "cheer_guide_song_id_fkey")) {
      throw new CheerGuideReferenceError();
    }
    throw error;
  }
}

/** operator 작업 파일의 정확한 ID만 조회하며 중복 매칭도 숨기지 않는다. */
export function findSongsByVideoIds(executor: DbExecutor, videoIds: string[]) {
  return executor
    .select({ id: song.id, title: song.title, slug: song.slug, youtubeId: song.youtubeId })
    .from(song)
    .where(inArray(song.youtubeId, videoIds));
}
