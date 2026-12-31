"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import type { AnalyticsRange } from "@oioi-bwg/contracts/analytics";
import { CalendarDays, RefreshCw } from "lucide-react";
import Link from "next/link";

import { adminPaths } from "@/shared/config/admin-routes";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

import { AdminPageLocation } from "../../_model/admin-location";
import { analyticsDateAgo, analyticsTime, parseDashboardRange } from "../_lib/analytics";
import type { useDashboardAnalytics } from "../_model/use-dashboard-analytics";

type HeaderState = Pick<
  ReturnType<typeof useDashboardAnalytics>,
  "range" | "setRange" | "rangeSearch" | "canRefresh" | "refresh" | "visibleReports"
>;

function PeriodDialog({ range, setRange }: Pick<HeaderState, "range" | "setRange">) {
  const [open, setOpen] = useState(false);
  const {
    register,
    reset,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<AnalyticsRange>({ defaultValues: range });
  const yesterday = analyticsDateAgo(1);
  const apply = handleSubmit((values) => {
    const parsed = parseDashboardRange(values);
    if (!parsed) {
      setError(
        "to",
        { message: "시작일과 종료일을 확인해 주세요. 어제까지 최대 366일을 선택할 수 있습니다." },
        { shouldFocus: true },
      );
      return;
    }
    void setRange(parsed);
    setOpen(false);
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) reset(range);
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" className="h-11 md:h-9">
          <CalendarDays aria-hidden />
          기간 변경
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>집계 기간 변경</DialogTitle>
          <DialogDescription>한국 시간 기준 어제까지 최대 366일을 조회합니다.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={apply}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="min-w-0 space-y-2">
              <Label htmlFor="analytics-from">시작일</Label>
              <Input
                id="analytics-from"
                type="date"
                className="h-11 dark:scheme-dark"
                required
                max={yesterday}
                {...register("from")}
              />
            </div>
            <div className="min-w-0 space-y-2">
              <Label htmlFor="analytics-to">종료일</Label>
              <Input
                id="analytics-to"
                type="date"
                className="h-11 dark:scheme-dark"
                required
                max={yesterday}
                aria-invalid={!!errors.to}
                aria-describedby={errors.to ? "analytics-range-error" : undefined}
                {...register("to")}
              />
            </div>
          </div>
          {errors.to && (
            <p id="analytics-range-error" className="text-destructive text-sm" role="alert">
              {errors.to.message}
            </p>
          )}
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" className="max-md:h-11">
                취소
              </Button>
            </DialogClose>
            <Button type="submit" className="max-md:h-11">
              적용
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DashboardHeader({ editing, state }: { editing: boolean; state: HeaderState }) {
  const { range, rangeSearch, visibleReports, canRefresh, refresh } = state;
  const showsAnalytics = visibleReports.length > 0;
  const latestRefresh = visibleReports
    .flatMap(({ data }) => (data ? [data.fetchedAt] : []))
    .sort()
    .at(-1);
  const returnHref = adminPaths.dashboard + rangeSearch;
  return (
    <header className="flex flex-wrap items-start justify-between gap-3">
      {editing && <AdminPageLocation title="대시보드 관리" parentHref={returnHref} />}
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {editing ? "대시보드 관리" : "대시보드"}
        </h1>
        {editing && (
          <p className="text-muted-foreground mt-2 text-sm">
            위젯 배치는 이 브라우저에 계정별로 저장됩니다.
          </p>
        )}
        {showsAnalytics && (
          <div
            aria-live="polite"
            className="text-muted-foreground mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums"
          >
            <p>
              집계 기간 {range.from} ~ {range.to} · KST
            </p>
            <p>
              최근 갱신{" "}
              {latestRefresh ? (
                <time dateTime={latestRefresh}>
                  {analyticsTime.format(new Date(latestRefresh))}
                </time>
              ) : (
                "—"
              )}
            </p>
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {!editing && showsAnalytics && (
          <>
            <PeriodDialog range={range} setRange={state.setRange} />
            <Button
              variant="outline"
              className="h-11 md:h-9"
              aria-label="통계 새로고침"
              disabled={!canRefresh}
              onClick={refresh}
            >
              <RefreshCw
                aria-hidden
                className={
                  visibleReports.some(({ isFetching }) => isFetching)
                    ? "motion-safe:animate-spin"
                    : undefined
                }
              />
              <span className="max-sm:sr-only">새로고침</span>
            </Button>
          </>
        )}
        <Button variant="outline" className="h-11 md:h-9" asChild>
          <Link href={editing ? returnHref : adminPaths.dashboardSettings + rangeSearch}>
            {editing ? "대시보드로 돌아가기" : "대시보드 관리"}
          </Link>
        </Button>
      </div>
    </header>
  );
}
