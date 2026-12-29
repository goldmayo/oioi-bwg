import "server-only";

import { and, eq, sql } from "drizzle-orm";

import type { DbExecutor } from "../db";
import { isPostgresForeignKeyViolation } from "../db/postgres-error";
import { CheerGuideReferenceError } from "./repository-error";
import { album, cheerGuide, cheerGuidePublication, cheerGuideSnapshot, song } from "../db/schema";

/** 내용·작성자·이력는 가져오지 않고 관리 목록에 필요한 관계를 한 번에 조회한다. */
export function findAdminCheerGuides(executor: DbExecutor) {
  return executor.query.cheerGuide.findMany({
    columns: { id: true, mode: true, updatedAt: true, legacyWriteTarget: true },
    extras: (guide) => ({ hasHistory: guideHasHistory(guide.id).as("has_history") }),
    orderBy: (guide, { desc, asc }) => [desc(guide.updatedAt), asc(guide.id)],
    with: {
      song: {
        columns: { id: true, title: true, slug: true, youtubeId: true },
        with: { album: { columns: { name: true, imgUrl: true } } },
      },
      currentPublication: {
        columns: { action: true },
        with: { snapshot: { columns: { sourceType: true, referenceYoutubeId: true } } },
      },
    },
  });
}

export async function lockSongForGuideWrite(executor: DbExecutor, id: string) {
  await executor.execute(sql`set local lock_timeout = '5s'`);
  await executor.execute(sql`set local statement_timeout = '30s'`);
  const [row] = await executor.select().from(song).where(eq(song.id, id)).for("update");
  return row;
}

/** 신규 Guide는 기존 즉시 공개 writer와 연결하지 않는다. */
export async function insertGuideDraft(
  executor: DbExecutor,
  input: Pick<typeof cheerGuide.$inferInsert, "songId" | "mode">,
) {
  const [row] = await executor
    .insert(cheerGuide)
    .values(input)
    .onConflictDoNothing({ target: [cheerGuide.songId, cheerGuide.mode] })
    .returning({ id: cheerGuide.id });
  return row;
}

export async function lockLegacyGuide(executor: DbExecutor, songId: string) {
  const [row] = await executor
    .select()
    .from(cheerGuide)
    .where(and(eq(cheerGuide.songId, songId), eq(cheerGuide.legacyWriteTarget, true)))
    .for("update");
  return row;
}

export async function findGuidePublication(
  executor: DbExecutor,
  guideId: string,
  publicationId: string,
) {
  const [row] = await executor
    .select({
      action: cheerGuidePublication.action,
      referenceYoutubeId: cheerGuideSnapshot.referenceYoutubeId,
      sourceType: cheerGuideSnapshot.sourceType,
      sourceUrl: cheerGuideSnapshot.sourceUrl,
      guideVideoUrl: cheerGuideSnapshot.guideVideoUrl,
      description: cheerGuideSnapshot.description,
    })
    .from(cheerGuidePublication)
    .innerJoin(cheerGuideSnapshot, eq(cheerGuideSnapshot.id, cheerGuidePublication.snapshotId))
    .where(
      and(
        eq(cheerGuidePublication.id, publicationId),
        eq(cheerGuidePublication.cheerGuideId, guideId),
      ),
    );
  return row;
}

export async function claimGuideVersion(executor: DbExecutor, id: string, expected: number) {
  const [row] = await executor
    .update(cheerGuide)
    .set({
      lockVersion: sql`${cheerGuide.lockVersion} + 1`,
      updatedAt: sql`now()`,
    })
    .where(and(eq(cheerGuide.id, id), eq(cheerGuide.lockVersion, expected)))
    .returning({ lockVersion: cheerGuide.lockVersion });
  return row;
}

export async function insertNextGuideSnapshot(
  executor: DbExecutor,
  data: Omit<typeof cheerGuideSnapshot.$inferInsert, "id" | "versionNo" | "createdAt">,
) {
  const [row] = await executor
    .insert(cheerGuideSnapshot)
    .values({
      ...data,
      versionNo: sql`(select coalesce(max(${cheerGuideSnapshot.versionNo}), 0) + 1 from ${cheerGuideSnapshot} where ${cheerGuideSnapshot.cheerGuideId} = ${data.cheerGuideId})`,
    })
    .returning({ id: cheerGuideSnapshot.id });
  if (!row) throw new Error("Guide snapshot was not created");
  return row;
}

export async function insertNextGuidePublication(
  executor: DbExecutor,
  data: Omit<typeof cheerGuidePublication.$inferInsert, "id" | "publicationNo" | "createdAt">,
) {
  const [row] = await executor
    .insert(cheerGuidePublication)
    .values({
      ...data,
      publicationNo: sql`(select coalesce(max(${cheerGuidePublication.publicationNo}), 0) + 1 from ${cheerGuidePublication} where ${cheerGuidePublication.cheerGuideId} = ${data.cheerGuideId})`,
    })
    .returning({ id: cheerGuidePublication.id });
  if (!row) throw new Error("Guide publication was not created");
  return row;
}

export function setGuidePublication(executor: DbExecutor, id: string, publicationId: string) {
  return executor
    .update(cheerGuide)
    .set({ currentPublicationId: publicationId })
    .where(eq(cheerGuide.id, id));
}

export function setGuideWorkingSnapshot(executor: DbExecutor, id: string, snapshotId: string) {
  return executor
    .update(cheerGuide)
    .set({ workingSnapshotId: snapshotId })
    .where(eq(cheerGuide.id, id));
}

export const publicGuideSummarySelection = {
  columns: { id: true, mode: true },
  with: {
    publications: { columns: { id: true }, limit: 1 },
    currentPublication: {
      columns: { action: true },
      with: { snapshot: { columns: { sourceType: true, referenceYoutubeId: true } } },
    },
  },
} as const;
export const publicGuideDetailSelection = {
  ...publicGuideSummarySelection,
  with: {
    ...publicGuideSummarySelection.with,
    currentPublication: {
      columns: { action: true },
      with: {
        snapshot: {
          columns: {
            sourceType: true,
            referenceYoutubeId: true,
            lyrics: true,
            sourceUrl: true,
            guideVideoUrl: true,
            description: true,
          },
        },
      },
    },
  },
} as const;

// 목록과 삭제가 같은 이력 판정을 사용하며 이력 내용은 읽지 않는다.
export function guideHasHistory(id: typeof cheerGuide.id) {
  return sql<boolean>`exists (select 1 from cheer_guide_snapshot s where s.cheer_guide_id = ${id}) or exists (select 1 from cheer_guide_publication p where p.cheer_guide_id = ${id})`;
}
export async function removeEmptyCheerGuide(executor: DbExecutor, id: string) {
  try {
    const [row] = await executor
      .delete(cheerGuide)
      .where(and(eq(cheerGuide.id, id), sql`not (${guideHasHistory(cheerGuide.id)})`))
      .returning({ id: cheerGuide.id, songId: cheerGuide.songId });
    return row;
  } catch (error) {
    if (
      [
        "cheer_guide_snapshot_cheer_guide_id_fkey",
        "cheer_guide_publication_cheer_guide_id_fkey",
      ].some((constraint) => isPostgresForeignKeyViolation(error, constraint))
    )
      throw new CheerGuideReferenceError();
    throw error;
  }
}
export async function findCheerGuideIdentity(executor: DbExecutor, id: string) {
  const [row] = await executor
    .select({ id: cheerGuide.id, songId: cheerGuide.songId })
    .from(cheerGuide)
    .where(eq(cheerGuide.id, id));
  return row;
}

/** 포인터·내용·CAS 버전을 하나의 SQL snapshot에서 읽는다. 기존 공개본은 편집 초기값일 뿐이다. */
export async function findGuideEditorRecord(executor: DbExecutor, id: string) {
  const snapshotId = sql`coalesce(${cheerGuide.workingSnapshotId}, ${cheerGuidePublication.snapshotId}, (select s.id from cheer_guide_snapshot s where s.cheer_guide_id = ${cheerGuide.id} order by s.version_no desc limit 1))`;
  const [row] = await executor
    .select({
      id: cheerGuide.id,
      mode: cheerGuide.mode,
      lockVersion: cheerGuide.lockVersion,
      song: {
        id: song.id,
        title: song.title,
        albumName: album.name,
        currentYoutubeId: song.youtubeId,
      },
      snapshot: {
        lyrics: cheerGuideSnapshot.lyrics,
        referenceYoutubeId: cheerGuideSnapshot.referenceYoutubeId,
        sourceType: cheerGuideSnapshot.sourceType,
        sourceUrl: cheerGuideSnapshot.sourceUrl,
        guideVideoUrl: cheerGuideSnapshot.guideVideoUrl,
        description: cheerGuideSnapshot.description,
      },
    })
    .from(cheerGuide)
    .innerJoin(song, eq(song.id, cheerGuide.songId))
    .innerJoin(album, eq(album.id, song.albumId))
    .leftJoin(cheerGuidePublication, eq(cheerGuidePublication.id, cheerGuide.currentPublicationId))
    .innerJoin(
      cheerGuideSnapshot,
      and(
        eq(cheerGuideSnapshot.id, snapshotId),
        eq(cheerGuideSnapshot.cheerGuideId, cheerGuide.id),
      ),
    )
    .where(eq(cheerGuide.id, id));
  return row;
}
