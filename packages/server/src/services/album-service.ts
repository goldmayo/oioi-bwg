import { consolePolicy } from "@oioi-bwg/authorization";
import "server-only";

import type {
  AdminAlbumList,
  AlbumDetail,
  AlbumSummary,
  RenderableAlbumSong,
  SaveAdminAlbum,
} from "@oioi-bwg/contracts/album";

import { auditAction } from "../audit/console-actions";
import { albumAuditFields } from "../audit/console-event";
import {
  type AuthenticatedRequestContext,
  type RequestContext,
  requireUser,
} from "../auth/request-context";
import { getDatabase } from "../db";
import { createEntityId } from "../db/entity-id";
import { AppError } from "../errors/app-error";
import {
  findAlbumBySlug,
  findAllAlbums,
  findVisibleAlbumsWithSongs,
  insertAlbum,
  lockAlbumForMutation,
  removeAlbum,
  updateAlbum,
} from "../repositories/album-repository";
import { AlbumSlugConflictError, CheerGuideReferenceError } from "../repositories/repository-error";
import { lockSongDeletionImpact } from "../repositories/song-repository";

import { defaultGuideIsOfficial } from "./cheer-guide-read";
import { consoleAuditScope, recordConsoleAudit } from "./console-audit";

type AlbumPersistenceRow = Awaited<ReturnType<typeof findAllAlbums>>[number];
type AlbumWithSongsPersistenceRow = Awaited<ReturnType<typeof findVisibleAlbumsWithSongs>>[number];
type AlbumSongPersistenceRow = AlbumWithSongsPersistenceRow["songs"][number];

function mapAlbum(row: AlbumPersistenceRow): AlbumSummary {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    imgUrl: row.imgUrl,
    color: row.color,
    releaseDate: row.releaseDate,
    isVisible: row.isVisible,
    createdAt: row.createdAt,
  };
}

function mapRenderableSong(song: AlbumSongPersistenceRow): RenderableAlbumSong | null {
  const { title, slug, youtubeId } = song;
  if (!title || !slug || youtubeId === null) return null;

  return {
    id: song.id,
    title,
    slug,
    youtubeId,
    isTitle: song.isTitle,
    hasOfficialCheer: defaultGuideIsOfficial(song.cheerGuides, youtubeId, song.hasOfficialCheer),
  };
}

function mapAlbumWithRenderableSongs(album: AlbumWithSongsPersistenceRow): AlbumDetail {
  return {
    ...mapAlbum(album),
    songs: album.songs.flatMap((song) => {
      const mapped = mapRenderableSong(song);
      return mapped ? [mapped] : [];
    }),
  };
}

export async function listVisibleAlbumsWithSongs() {
  const rows = await findVisibleAlbumsWithSongs(getDatabase());
  return rows.map(mapAlbumWithRenderableSongs);
}

export async function getAlbumDetailBySlug(slug: string) {
  const row = await findAlbumBySlug(getDatabase(), slug);
  return row ? mapAlbumWithRenderableSongs(row) : undefined;
}

/** HTTP 전달 계층이 사용할 공개 앨범 조회 use case다. */
export async function requireAlbumDetailBySlug(slug: string) {
  const album = await getAlbumDetailBySlug(slug);

  if (!album) {
    throw new AppError("ALBUM_NOT_FOUND");
  }

  return album;
}

function requireAdmin(ctx: RequestContext): asserts ctx is AuthenticatedRequestContext {
  requireUser(ctx);
  if (!consolePolicy.canManage(ctx.ability)) throw new AppError("FORBIDDEN");
}

export async function listAdminAlbums(ctx: RequestContext): Promise<AdminAlbumList> {
  requireAdmin(ctx);
  const rows = await findAllAlbums(getDatabase());
  return { items: rows.map(mapAlbum), nextCursor: null };
}

export async function createAlbum(
  ctx: RequestContext,
  input: SaveAdminAlbum,
): Promise<AlbumSummary> {
  requireAdmin(ctx);
  const scope = consoleAuditScope(ctx);
  try {
    return await getDatabase().transaction(async (tx) => {
      const [album] = await insertAlbum(tx, input);
      if (!album) throw new Error("Album was not created");
      await recordConsoleAudit(tx, {
        ...scope,
        id: createEntityId(),
        action: auditAction.albumCreated,
        outcome: "success",
        details: { albumId: album.id, fields: [...albumAuditFields], isVisible: album.isVisible },
      });
      return mapAlbum(album);
    });
  } catch (error) {
    if (error instanceof AlbumSlugConflictError) {
      throw new AppError("ALBUM_SLUG_ALREADY_EXISTS");
    }
    throw error;
  }
}

export async function editAlbum(
  ctx: RequestContext,
  id: string,
  input: SaveAdminAlbum,
): Promise<AlbumSummary> {
  requireAdmin(ctx);
  const scope = consoleAuditScope(ctx);
  try {
    return await getDatabase().transaction(async (tx) => {
      const before = await lockAlbumForMutation(tx, id);
      if (!before) throw new AppError("ALBUM_NOT_FOUND");
      const [album] = await updateAlbum(tx, id, input);
      if (!album) throw new AppError("ALBUM_NOT_FOUND");
      // releaseDate 등 DB가 정규화한 값을 비교한다.
      const fields = albumAuditFields.filter((field) => before[field] !== album[field]);
      if (fields.length) {
        await recordConsoleAudit(tx, {
          ...scope,
          id: createEntityId(),
          action: auditAction.albumUpdated,
          outcome: "success",
          details: {
            albumId: id,
            fields,
            ...(fields.includes("isVisible")
              ? { visibility: { before: before.isVisible, after: album.isVisible } }
              : {}),
          },
        });
      }
      return mapAlbum(album);
    });
  } catch (error) {
    if (error instanceof AlbumSlugConflictError) {
      throw new AppError("ALBUM_SLUG_ALREADY_EXISTS");
    }
    throw error;
  }
}

export async function deleteAlbum(ctx: RequestContext, id: string) {
  requireAdmin(ctx);
  const scope = consoleAuditScope(ctx);
  try {
    await getDatabase().transaction(async (tx) => {
      if (!(await lockAlbumForMutation(tx, id))) throw new AppError("ALBUM_NOT_FOUND");
      const { songCount, waveforms } = await lockSongDeletionImpact(tx, { albumId: id });
      const [album] = await removeAlbum(tx, id);
      if (!album) throw new AppError("ALBUM_NOT_FOUND");
      await recordConsoleAudit(tx, {
        ...scope,
        id: createEntityId(),
        action: auditAction.albumDeleted,
        outcome: "success",
        details: { albumId: id, songCount, ...waveforms },
      });
    });
  } catch (error) {
    if (error instanceof CheerGuideReferenceError) throw new AppError("CONTENT_HAS_CHEER_GUIDE");
    throw error;
  }
}
