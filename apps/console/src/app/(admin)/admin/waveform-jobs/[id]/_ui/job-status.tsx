"use client";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CircleCheck, Clock3, Loader2, OctagonX, RefreshCw } from "lucide-react";
import Link from "next/link";

import { canRefreshWaveformJob, waveformQueries } from "@/entities/waveform";

import { ApiError, getHttpErrorStatus } from "@/shared/api/http-errors";
import { adminLinks, adminPaths } from "@/shared/config/admin-routes";
import { Button } from "@/shared/ui/button";

import { useNotificationContext } from "../../../../_ui/notification-provider";

const states = {
  QUEUED: {
    title: "파형 생성 순서를 기다리고 있습니다.",
    description: "결과가 준비되면 알림에서 확인할 수 있습니다.",
    icon: Clock3,
    color: "text-muted-foreground",
  },
  RUNNING: {
    title: "파형을 생성하고 있습니다.",
    description: "다른 작업을 계속해도 됩니다. 완료되면 알림에서 확인할 수 있습니다.",
    icon: Loader2,
    color: "text-muted-foreground",
  },
  SUCCEEDED: {
    title: "파형 생성을 완료했습니다.",
    description: "곡 정보에서 편집할 응원법을 확인할 수 있습니다.",
    icon: CircleCheck,
    color: "text-success",
  },
  FAILED: {
    title: "파형을 생성하지 못했습니다.",
    description: "기존 가사는 계속 편집할 수 있습니다.",
    icon: OctagonX,
    color: "text-destructive",
  },
};
const loading = {
  title: "작업 결과를 불러오고 있습니다.",
  description: null,
  icon: Loader2,
  color: "text-muted-foreground",
};
function describeProblem(error: unknown) {
  const status = getHttpErrorStatus(error);
  switch (status) {
    case 401:
      return "로그인 상태를 다시 확인해 주세요.";
    case 403:
      return "이 작업의 결과를 볼 권한이 없습니다.";
    case 404:
      return "작업을 찾을 수 없습니다. 곡이나 작업이 삭제됐을 수 있습니다.";
    case 429:
      return error instanceof ApiError && error.retryAfterSeconds
        ? `조회 요청이 많습니다. ${error.retryAfterSeconds}초 후 다시 조회해 주세요.`
        : "조회 요청이 많습니다. 잠시 후 다시 조회해 주세요.";
    default:
      return canRefreshWaveformJob(error)
        ? "현재 상태를 불러오지 못했습니다. 잠시 후 다시 조회해 주세요."
        : "작업 정보를 확인할 수 없습니다. 알림 내역에서 해당 작업을 확인해 주세요.";
  }
}
const reasons = {
  ENQUEUE_FAILED: "작업을 시작하지 못했습니다.",
  PROCESSING_FAILED: "파형 처리 중 오류가 발생했습니다.",
  DLQ: "작업 처리를 완료하지 못했습니다.",
  DELIVERY_EXPIRED: "처리 기한 내에 작업을 완료하지 못했습니다.",
  SOURCE_CHANGED: "작업 중 원본 영상이 변경되었습니다.",
};
const date = new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short" });

export function WaveformJobStatus({ id }: { id: string }) {
  const { accountId } = useNotificationContext();
  const query = useQuery(waveformQueries.job(accountId, id));
  const { error, isFetching } = query;
  const status = getHttpErrorStatus(error);
  const transient = canRefreshWaveformJob(error);
  const canRetry = transient || status === 429;
  const job = transient ? query.data : undefined;
  const state = job ? states[job.status] : loading;
  const Icon = state.icon;
  const reason = job?.status === "FAILED" && job.errorCode ? reasons[job.errorCode] : null;

  return (
    <div className="bg-card space-y-5 rounded-xl border p-5 break-keep sm:p-6">
      {error && (
        <div role="alert" className="flex items-start gap-2.5 text-sm leading-6">
          <OctagonX size={20} aria-hidden className="text-destructive mt-0.5 shrink-0" />
          <p>{describeProblem(error)}</p>
        </div>
      )}
      {(job || !error) && (
        <div role="status">
          {error && <p className="text-muted-foreground mb-2 text-sm">마지막으로 확인한 결과</p>}
          <div className="flex items-start gap-2.5">
            <Icon
              size={20}
              aria-hidden
              className={`mt-1 shrink-0 ${state.color} ${!error && Icon === Loader2 ? "motion-safe:animate-spin" : ""}`}
            />
            <h2 className="text-base leading-7 font-semibold sm:text-lg">{state.title}</h2>
          </div>
          {reason && <p className="mt-2 text-sm leading-6">{reason}</p>}
          {!error && state.description && (
            <p className={`text-muted-foreground text-sm leading-6 ${reason ? "" : "mt-2"}`}>
              {state.description}
            </p>
          )}
        </div>
      )}

      {job ? (
        <dl className="border-border my-6 divide-y border-y text-sm sm:flex sm:divide-y-0">
          <div className="flex items-center justify-between gap-3 py-3 sm:flex-1 sm:justify-start">
            <dt className="text-muted-foreground shrink-0">요청 시각</dt>
            <dd className="text-right tabular-nums">
              <time dateTime={job.createdAt}>{date.format(new Date(job.createdAt))}</time>
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-3 sm:flex-1 sm:justify-start">
            <dt className="text-muted-foreground shrink-0">종료 시각</dt>
            <dd className="text-right tabular-nums">
              {job.finishedAt ? (
                <time dateTime={job.finishedAt}>{date.format(new Date(job.finishedAt))}</time>
              ) : error ? (
                "확인 당시 진행 중"
              ) : (
                "아직 종료되지 않음"
              )}
            </dd>
          </div>
        </dl>
      ) : null}

      <div className="grid gap-2 sm:flex sm:flex-wrap sm:gap-3">
        {job && (
          <Button asChild className="min-h-11">
            <Link href={adminLinks.song(job.songId)} prefetch={false}>
              곡 정보 보기 <ArrowRight size={16} aria-hidden />
            </Link>
          </Button>
        )}
        {canRetry && (
          <Button
            variant={job ? "outline" : "default"}
            className="min-h-11"
            disabled={isFetching}
            onClick={() => void query.refetch()}
          >
            <RefreshCw
              size={16}
              aria-hidden
              className={isFetching ? "motion-safe:animate-spin" : undefined}
            />
            {isFetching ? "조회 중…" : error ? "상태 다시 조회" : "상태 새로고침"}
          </Button>
        )}
        {error && (
          <Button asChild variant={canRetry ? "ghost" : "default"} className="min-h-11">
            {status === 401 ? (
              <Link href="/admin-login" prefetch={false}>
                다시 로그인
              </Link>
            ) : status === 403 ? (
              <Link href="/" prefetch={false}>
                콘솔 첫 화면으로
              </Link>
            ) : (
              <Link href={adminPaths.notificationList} prefetch={false}>
                알림 내역으로
              </Link>
            )}
          </Button>
        )}
      </div>
    </div>
  );
}
