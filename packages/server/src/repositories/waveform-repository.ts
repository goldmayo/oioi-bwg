import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { WaveformData } from "@oioi-bwg/contracts/waveform";
import type { DbExecutor } from "../db";
import { createEntityId } from "../db/entity-id";
import { song, waveform, waveformJob, waveformJobRequester } from "../db/schema";
import { notificationRecipients } from "./notification-recipient";
export async function lockWaveformSong(db: DbExecutor, id: string) {
  await db.execute(sql`set local lock_timeout = '5s'`);
  const [row] = await db.select().from(song).where(eq(song.id, id)).for("update");
  return row;
}
export async function findWaveformJob(db: DbExecutor, id: string) {
  const [row] = await db
    .select({ job: waveformJob, slug: song.slug })
    .from(waveformJob)
    .innerJoin(song, eq(song.id, waveformJob.songId))
    .where(eq(waveformJob.id, id));
  return row;
}
export async function lockWaveformJob(db: DbExecutor, id: string) {
  const [row] = await db.select().from(waveformJob).where(eq(waveformJob.id, id)).for("update");
  return row;
}
export async function findActiveWaveformJob(db: DbExecutor, songId: string, videoId: string) {
  const [row] = await db
    .select()
    .from(waveformJob)
    .where(
      and(
        eq(waveformJob.songId, songId),
        eq(waveformJob.videoId, videoId),
        inArray(waveformJob.status, ["QUEUED", "RUNNING"]),
      ),
    );
  return row;
}
/** Song 잠금 안에서 JSONB 동등성을 검사해 동시 업로드·응답 유실 재시도를 재사용한다. */
export async function findMatchingWaveformJob(db: DbExecutor, songId: string, data: WaveformData) {
  const [row] = await db
    .select({ job: waveformJob })
    .from(waveformJob)
    .innerJoin(waveform, eq(waveform.songId, waveformJob.songId))
    .where(
      and(
        eq(waveformJob.songId, songId),
        eq(waveformJob.videoId, data.source.id),
        eq(waveform.videoId, data.source.id),
        eq(waveformJob.status, "SUCCEEDED"),
        sql`${waveform.data} = ${JSON.stringify(data)}::jsonb`,
      ),
    )
    .orderBy(desc(waveformJob.finishedAt))
    .limit(1);
  return row?.job;
}
export async function insertWaveformJob(db: DbExecutor, songId: string, videoId: string) {
  const [row] = await db.insert(waveformJob).values({ songId, videoId }).returning();
  return row!;
}
export async function insertWaveformRequester(db: DbExecutor, jobId: string, accountId: string) {
  await db.insert(waveformJobRequester).values({ jobId, accountId }).onConflictDoNothing();
}
export function findWaveformRecipients(
  db: DbExecutor,
  jobId: string,
  organizationId: string | null,
) {
  const recipient = notificationRecipients(db, organizationId);
  return db
    .select({ accountId: waveformJobRequester.accountId })
    .from(waveformJobRequester)
    .innerJoin(recipient, eq(recipient.id, waveformJobRequester.accountId))
    .where(eq(waveformJobRequester.jobId, jobId));
}
export async function updateWaveformJob(
  db: DbExecutor,
  id: string,
  values: Partial<Omit<typeof waveformJob.$inferInsert, "id" | "songId" | "videoId">>,
) {
  const [row] = await db.update(waveformJob).set(values).where(eq(waveformJob.id, id)).returning();
  return row!;
}
export async function storeWaveform(
  db: DbExecutor,
  values: Pick<typeof waveform.$inferInsert, "songId" | "videoId" | "data">,
) {
  // Song당 한 행이다. 충돌 시 기존 ID를 유지하므로 반환된 ID로 실제 교체를 구별한다.
  const id = createEntityId();
  const [saved] = await db
    .insert(waveform)
    .values({ ...values, id })
    .onConflictDoUpdate({
      target: waveform.songId,
      set: { videoId: sql`excluded.video_id`, data: sql`excluded.data`, generatedAt: sql`now()` },
      setWhere: sql`${waveform.videoId} <> excluded.video_id or ${waveform.data} <> excluded.data`,
    })
    .returning({ id: waveform.id });
  return saved ? { replaced: saved.id !== id } : undefined;
}

/** 현재 참조 영상과 같은 파형만 읽으며 결과가 없어도 곡 존재 여부를 구분한다. */
export async function findSongWaveform(db: DbExecutor, id: string) {
  const [row] = await db
    .select({ videoId: song.youtubeId, data: waveform.data })
    .from(song)
    .leftJoin(waveform, and(eq(waveform.songId, song.id), eq(waveform.videoId, song.youtubeId)))
    .where(eq(song.id, id));
  return row;
}
