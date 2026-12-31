"use client";

import { CircleAlert } from "lucide-react";
import Link from "next/link";

import { canRefreshAnalytics } from "@/entities/analytics-report";

import { ApiError, getHttpErrorStatus } from "@/shared/api/http-errors";
import { Button } from "@/shared/ui/button";

import { analyticsTime } from "../_lib/analytics";
import type { AnalyticsResult } from "../_model/use-dashboard-analytics";

export function AnalyticsStatus({ title, query }: { title: string; query: AnalyticsResult }) {
  const status = getHttpErrorStatus(query.error);
  return (
    <div className="space-y-2 text-sm" aria-live="polite">
      {query.isFetching && (
        <p className="text-muted-foreground" role="status">
          {query.data ? "갱신 중입니다." : "조회 중입니다."}
        </p>
      )}
      {query.isError && (
        <div className="flex flex-wrap items-center justify-between gap-2" role="alert">
          <p className="flex items-center gap-2 break-keep">
            <CircleAlert className="text-destructive size-4 shrink-0" aria-hidden="true" />
            {status === 403
              ? "이 보고서를 조회할 권한이 없습니다."
              : status === 401
                ? "로그인이 필요합니다."
                : query.error instanceof ApiError
                  ? query.error.message
                  : "통계를 불러오지 못했습니다."}
          </p>
          {status === 401 ? (
            <Button asChild variant="outline" size="sm">
              <Link href="/admin-login">관리자 로그인</Link>
            </Button>
          ) : (
            canRefreshAnalytics(query.error) && (
              <Button
                variant="outline"
                size="sm"
                className="min-h-11 sm:min-h-8"
                aria-label={`${title} 다시 시도`}
                disabled={query.isFetching}
                onClick={() => {
                  void query.refetch({ cancelRefetch: false });
                }}
              >
                다시 시도
              </Button>
            )
          )}
        </div>
      )}
      {query.data && query.isError && (
        <p className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums">
          <span>마지막 성공 결과 {analyticsTime.format(new Date(query.data.fetchedAt))}</span>
          <span>
            {query.data.from} ~ {query.data.to}
          </span>
        </p>
      )}
      {query.data && (query.data.thresholded || query.data.sampled) && (
        <p className="text-muted-foreground text-xs">
          GA4 데이터 기준 또는 표본 추출이 적용된 집계입니다.
        </p>
      )}
    </div>
  );
}
