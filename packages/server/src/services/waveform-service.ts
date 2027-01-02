import "server-only";
import { consolePolicy, waveformPolicy } from "@oioi-bwg/authorization";
import type {
  WaveformData,
  WaveformEnqueuedInput,
  WaveformJob,
  WaveformQueuePayload,
  WaveformStartInput,
  WaveformTerminal,
} from "@oioi-bwg/contracts/waveform";
import { auditAction } from "../audit/console-actions";
import type { ConsoleEvent } from "../audit/console-event";
import { requireUser, type RequestContext } from "../auth/request-context";
import { getDatabase, type DbExecutor, type Transaction } from "../db";
import { createEntityId } from "../db/entity-id";
import { AppError } from "../errors/app-error";
import {
  findActiveWaveformJob,
  findMatchingWaveformJob,
  findSongWaveform,
  findWaveformJob,
  findWaveformRecipients,
  insertWaveformJob,
  insertWaveformRequester,
  lockWaveformJob,
  lockWaveformSong,
  storeWaveform,
  updateWaveformJob,
} from "../repositories/waveform-repository";
import { recordConsoleAudit, authenticatedAuditScope } from "./console-audit";
import { recordWaveformNotification } from "./notification-service";
function admin(ctx: RequestContext) {
  requireUser(ctx);
  if (!consolePolicy.canManage(ctx.ability)) throw new AppError("FORBIDDEN");
  return ctx.user.id;
}
function project(
  ctx: RequestContext,
  row: NonNullable<Awaited<ReturnType<typeof findWaveformJob>>>,
): WaveformJob {
  const { job, slug } = row;
  return {
    id: job.id,
    songId: job.songId,
    videoId: job.videoId,
    status: job.status,
    errorCode: job.errorCode,
    createdAt: new Date(job.createdAt).toISOString(),
    finishedAt: job.finishedAt ? new Date(job.finishedAt).toISOString() : null,
    editorHref:
      consolePolicy.canManage(ctx.ability) && slug
        ? `/admin/edit/${encodeURIComponent(slug)}`
        : null,
  };
}
export async function getWaveformJob(ctx: RequestContext, id: string) {
  admin(ctx);
  const row = await findWaveformJob(getDatabase(), id);
  if (!row) throw new AppError("WAVEFORM_JOB_NOT_FOUND");
  return project(ctx, row);
}
/** JSON 조회는 생성 권한/Queue와 독립이며 기존 가사와 Cue를 변경하지 않는다. */
export async function getSongWaveform(ctx: RequestContext, id: string) {
  requireUser(ctx);
  if (!waveformPolicy.canRead(ctx.ability)) throw new AppError("FORBIDDEN");
  const row = await findSongWaveform(getDatabase(), id);
  if (!row) throw new AppError("SONG_NOT_FOUND");
  return row.data && row.data.source.id === row.videoId ? row.data : null;
}

type Registration = Extract<ConsoleEvent, { action: typeof auditAction.waveformRegistered }>;

/** 성공 Job과 같은 트랜잭션에서 실제로 저장한 결과만 기록한다. 요청자는 알림 대상이다. */
async function registerWaveform(
  tx: Transaction,
  job: Pick<WaveformJob, "id" | "songId" | "videoId">,
  data: WaveformData,
  scope: Pick<Registration, "organizationId" | "actor">,
) {
  const change = await storeWaveform(tx, { songId: job.songId, videoId: job.videoId, data });
  if (!change) return;
  await recordConsoleAudit(tx, {
    ...scope,
    id: createEntityId(),
    action: auditAction.waveformRegistered,
    outcome: "success",
    details: { jobId: job.id, replaced: change.replaced },
  });
}

/** 관리자 로컬 분석 결과를 원자적으로 등록한다. Runner attempt를 사칭하지 않는다. */
export async function importSongWaveform(
  ctx: RequestContext,
  songId: string,
  result: WaveformData,
  options: { replaceExisting?: boolean } = {},
) {
  requireUser(ctx);
  if (!waveformPolicy.canRegister(ctx.ability)) throw new AppError("FORBIDDEN");
  const scope = authenticatedAuditScope(ctx);
  const accountId = ctx.user.id;
  return getDatabase().transaction(async (tx) => {
    const song = await lockWaveformSong(tx, songId);
    if (!song) throw new AppError("SONG_NOT_FOUND");
    if (song.youtubeId !== result.source.id) throw new AppError("WAVEFORM_SOURCE_INVALID");
    if (options.replaceExisting === false) {
      const current = await findSongWaveform(tx, songId);
      if (current?.data && current.data.source.id === song.youtubeId)
        throw new AppError("WAVEFORM_ALREADY_EXISTS");
    }
    const active = await findActiveWaveformJob(tx, songId, result.source.id);
    const matching = !active && (await findMatchingWaveformJob(tx, songId, result));
    if (matching) return project(ctx, { job: matching, slug: song.slug });
    const job = active ?? (await insertWaveformJob(tx, songId, result.source.id));
    await lockWaveformJob(tx, job.id);
    await insertWaveformRequester(tx, job.id, accountId);
    const finished = await updateWaveformJob(tx, job.id, {
      status: "SUCCEEDED",
      attemptId: createEntityId(),
      startedAt: job.startedAt ?? new Date().toISOString(),
      errorCode: null,
      finishedAt: new Date().toISOString(),
    });
    await registerWaveform(tx, finished, result, scope);
    await notifyWaveformRequesters(tx, job.id, "SUCCEEDED", scope.organizationId);
    return project(ctx, { job: finished, slug: song.slug });
  });
}
async function notifyWaveformRequesters(
  tx: Transaction,
  jobId: string,
  status: "SUCCEEDED" | "FAILED",
  organizationId: string | null,
) {
  for (const requester of await findWaveformRecipients(tx, jobId, organizationId))
    await recordWaveformNotification(tx, {
      accountId: requester.accountId,
      jobId,
      type: status === "SUCCEEDED" ? "WAVEFORM_SUCCEEDED" : "WAVEFORM_FAILED",
    });
}
/** 서비스 토큰을 검증한 Console 내부 adapter만 호출한다. */
export async function getRunnerWaveformJob(id: string) {
  const row = await findWaveformJob(getDatabase(), id);
  if (!row) throw new AppError("WAVEFORM_JOB_NOT_FOUND");
  return projectRunner(row.job);
}
function projectRunner(job: NonNullable<Awaited<ReturnType<typeof lockWaveformJob>>>) {
  return {
    id: job.id,
    songId: job.songId,
    videoId: job.videoId,
    status: job.status,
    attemptId: job.attemptId,
    enqueuedAt: job.enqueuedAt ? new Date(job.enqueuedAt).toISOString() : null,
  };
}
async function lockRunnerJob(tx: DbExecutor, input: WaveformQueuePayload) {
  const found = await findWaveformJob(tx, input.jobId);
  if (!found) throw new AppError("WAVEFORM_JOB_NOT_FOUND");
  const song = await lockWaveformSong(tx, found.job.songId);
  const job = await lockWaveformJob(tx, input.jobId);
  if (!song || !job) throw new AppError("WAVEFORM_JOB_NOT_FOUND");
  if (job.songId !== input.songId || job.videoId !== input.videoId)
    throw new AppError("WAVEFORM_SOURCE_INVALID");
  return { job, song };
}
/** PutMessages 성공을 확인한 Runner만 호출한다. 첫 확인을 보존하며 상태는 변경하지 않는다. */
export async function recordWaveformEnqueued(input: WaveformEnqueuedInput) {
  return getDatabase().transaction(async (tx) => {
    const { job } = await lockRunnerJob(tx, input);
    return projectRunner(
      job.enqueuedAt
        ? job
        : await updateWaveformJob(tx, job.id, {
            enqueuedAt: new Date(input.enqueuedAt).toISOString(),
          }),
    );
  });
}
/** 보호된 운영 설정의 승인 목록을 Song 잠금 안에서 검사한다. 사용자 입력으로 목록을 받지 않는다. */
export async function requestWaveformJob(
  ctx: RequestContext,
  songId: string,
  allowedVideoIds: readonly string[],
) {
  const accountId = admin(ctx);
  return getDatabase().transaction(async (tx) => {
    const song = await lockWaveformSong(tx, songId);
    if (!song) throw new AppError("SONG_NOT_FOUND");
    if (!song.youtubeId || !/^[A-Za-z0-9_-]{11}$/.test(song.youtubeId))
      throw new AppError("WAVEFORM_SOURCE_INVALID");
    if (!allowedVideoIds.includes(song.youtubeId)) throw new AppError("FORBIDDEN");
    const existing = await findActiveWaveformJob(tx, songId, song.youtubeId);
    const job = existing ?? (await insertWaveformJob(tx, songId, song.youtubeId));
    // Song → Job → requester 순서를 terminal 경로와 통일한다.
    await lockWaveformJob(tx, job.id);
    await insertWaveformRequester(tx, job.id, accountId);
    return { job: project(ctx, { job, slug: song.slug }), created: !existing };
  });
}
/** Runner가 visibility 소유권과 이전 container 정리를 확인한 뒤 호출할 내부 use case다. */
export async function startWaveformJob(input: WaveformStartInput) {
  return getDatabase().transaction(async (tx) => {
    const { job, song } = await lockRunnerJob(tx, input);
    if (
      job.status === "SUCCEEDED" ||
      job.status === "FAILED" ||
      job.attemptId !== input.expectedAttemptId
    )
      return { ...projectRunner(job), started: false };
    if (song.youtubeId !== job.videoId) throw new AppError("WAVEFORM_SOURCE_INVALID");
    const current = await updateWaveformJob(tx, job.id, {
      status: "RUNNING",
      attemptId: createEntityId(),
      startedAt: new Date().toISOString(),
    });
    return { ...projectRunner(current), started: true };
  });
}
/** 검증된 내부 결과만 받는다. 결과·terminal·요청자별 알림·기기 발송 대기를 함께 commit한다. */
export async function completeWaveformJob(
  input: WaveformTerminal,
  organizationId: string | null | undefined,
) {
  const found = await findWaveformJob(getDatabase(), input.jobId);
  if (!found) throw new AppError("WAVEFORM_JOB_NOT_FOUND");
  return getDatabase().transaction(async (tx) => {
    const song = await lockWaveformSong(tx, found.job.songId);
    const job = await lockWaveformJob(tx, input.jobId);
    if (!song || !job) throw new AppError("WAVEFORM_JOB_NOT_FOUND");
    const ack = (applied: boolean) => ({
      jobId: job.id,
      status: job.status,
      attemptId: job.attemptId,
      applied,
    });
    if (job.status === "SUCCEEDED" || job.status === "FAILED" || job.attemptId !== input.attemptId)
      return ack(false);
    // 미전달 확정은 미시작 Job에만 적용한다. null 자체를 미전달의 근거로 삼지 않는다.
    if (
      input.status === "FAILED" &&
      input.errorCode === "ENQUEUE_FAILED" &&
      (job.status !== "QUEUED" || job.attemptId !== null || job.enqueuedAt !== null)
    )
      return ack(false);
    let status = input.status;
    let errorCode = input.status === "FAILED" ? input.errorCode : null;
    if (
      input.status === "SUCCEEDED" &&
      (song.youtubeId !== job.videoId || input.result.source.id !== job.videoId)
    ) {
      status = "FAILED";
      errorCode = "SOURCE_CHANGED";
    }
    await updateWaveformJob(tx, job.id, {
      status,
      errorCode,
      finishedAt: new Date().toISOString(),
    });
    if (input.status === "SUCCEEDED" && status === "SUCCEEDED") {
      await registerWaveform(tx, job, input.result, {
        organizationId: null,
        actor: { channel: "worker" },
      });
    }
    // 인증이 중단된 동안에도 작업 결과는 보존하고 Auth.js로 대체하지 않는다.
    if (organizationId !== undefined)
      await notifyWaveformRequesters(tx, job.id, status, organizationId);
    return { ...ack(true), status };
  });
}
