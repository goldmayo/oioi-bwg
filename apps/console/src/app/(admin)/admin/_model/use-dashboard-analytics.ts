"use client";

import { useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { parseAsString, useQueryStates } from "nuqs";

import { analyticsQuery, canRefreshAnalytics } from "@/entities/analytics-report";

import { getHttpErrorStatus } from "@/shared/api/http-errors";

import { type AnalyticsMetric, analyticsPreset, parseDashboardRange } from "../_lib/analytics";

import type { WidgetId } from "./dashboard-layout";

const reportWidgets = ["summary", "trend", "pages", "traffic", "devices", "browsers"] as const;

const urlState = {
  from: parseAsString.withDefault(""),
  to: parseAsString.withDefault(""),
};

export function useDashboardAnalytics(accountId: string, hidden: readonly WidgetId[]) {
  const [urlRange, setRange] = useQueryStates(urlState);
  const selected = parseDashboardRange(urlRange);
  const range = selected ?? analyticsPreset(28);
  const [metric, setMetric] = useState<AnalyticsMetric>("users");
  const [traffic, setTraffic] = useState<"channels" | "sources">("sources");
  const reports = useQueries({
    queries: reportWidgets.map((id) =>
      analyticsQuery(
        accountId,
        { ...range, report: id === "traffic" ? traffic : id },
        !hidden.includes(id),
      ),
    ),
  }).map(({ data, isPending, isFetching, error, isError, refetch }) => {
    // 재조회가 거절되면 이전에 집계한 수치도 숨긴다.
    const status = getHttpErrorStatus(error);
    return {
      data: status === 401 || status === 403 ? undefined : data,
      isPending,
      isFetching,
      error,
      isError,
      refetch,
    };
  });
  const visibleReports = reports.filter((_, index) => !hidden.includes(reportWidgets[index]));
  const refreshable = visibleReports.filter(({ error }) => canRefreshAnalytics(error));
  const refresh = () => {
    for (const report of refreshable) void report.refetch({ cancelRefetch: false });
  };
  return {
    range,
    setRange,
    rangeSearch: selected ? "?" + new URLSearchParams(selected) : "",
    metric,
    setMetric,
    traffic,
    setTraffic,
    reports,
    visibleReports,
    refresh,
    canRefresh: refreshable.length > 0 && !refreshable.some(({ isFetching }) => isFetching),
  };
}

export type AnalyticsResult = ReturnType<typeof useDashboardAnalytics>["reports"][number];
