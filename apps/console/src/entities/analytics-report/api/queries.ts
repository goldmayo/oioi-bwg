"use client";

import {
  type AnalyticsInput,
  type AnalyticsReport,
  analyticsReportSchema,
} from "@oioi-bwg/contracts/analytics";
import { queryOptions } from "@tanstack/react-query";

import { http } from "@/shared/api/http-client";
import {
  ApiError,
  ClientContractError,
  getHttpErrorStatus,
  parseClientResponse,
} from "@/shared/api/http-errors";

/** GA4 속성의 서울 시간 오후 5시를 다음 자동 갱신 시각으로 사용한다. */
function nextRefresh(at: number) {
  const next = new Date(at);
  next.setUTCHours(8, 0, 0, 0);
  if (next.getTime() <= at) next.setUTCDate(next.getUTCDate() + 1);
  return next.getTime();
}

export function canRefreshAnalytics(error: unknown) {
  if (error instanceof ClientContractError) return false;
  if (error instanceof ApiError && error.code === "ANALYTICS_NOT_CONFIGURED") return false;
  const status = getHttpErrorStatus(error);
  return status === undefined || status === 408 || status === 429 || status >= 500;
}

export function analyticsQuery(accountId: string, input: AnalyticsInput, visible = true) {
  return queryOptions<AnalyticsReport>({
    queryKey: ["analytics", accountId, input],
    enabled: (query) => visible && canRefreshAnalytics(query.state.error),
    queryFn: async ({ signal }) =>
      parseClientResponse(
        analyticsReportSchema.refine(
          ({ report, from, to }) =>
            report === input.report && from === input.from && to === input.to,
        ),
        await http.get(`/api/admin/analytics?${new URLSearchParams(input)}`, {
          signal,
          timeout: 30_000,
        }),
      ),
    staleTime: (query) =>
      Math.max(0, nextRefresh(query.state.dataUpdatedAt) - query.state.dataUpdatedAt),
    refetchInterval: () => Math.max(1_000, nextRefresh(Date.now()) - Date.now()),
    refetchOnWindowFocus: true,
    retry: false,
  });
}
