"use client";
import { waveformDataSchema, waveformJobSchema } from "@oioi-bwg/contracts/waveform";
import { queryOptions } from "@tanstack/react-query";

import { http } from "@/shared/api/http-client";
import {
  ClientContractError,
  getHttpErrorStatus,
  parseClientResponse,
} from "@/shared/api/http-errors";

/** 삭제·권한 거절 및 응답 계약 오류는 포커스 복귀나 다른 곡의 완료 알림으로 다시 읽지 않는다. */
export function canRefreshWaveformJob(error: unknown) {
  if (error instanceof ClientContractError) return false;
  const status = getHttpErrorStatus(error);
  return status === undefined || status >= 500;
}
export const waveformQueryKeys = {
  all: (accountId: string) => ["waveform", accountId] as const,
  song: (accountId: string, songId: string) => ["waveform", accountId, "song", songId] as const,
};
export const waveformQueries = {
  song: (accountId: string, songId: string) =>
    queryOptions({
      queryKey: waveformQueryKeys.song(accountId, songId),
      queryFn: async ({ signal }) =>
        parseClientResponse(
          waveformDataSchema.nullable(),
          await http.get(`/api/admin/songs/${songId}/waveform`, { signal }),
        ),
      refetchOnWindowFocus: "always",
      refetchOnReconnect: "always",
    }),
  job: (accountId: string, id: string) =>
    queryOptions({
      queryKey: [...waveformQueryKeys.all(accountId), id],
      queryFn: async ({ signal }) =>
        parseClientResponse(
          waveformJobSchema,
          await http.get(`/api/admin/waveform-jobs/${id}`, { signal, cache: "no-store" }),
        ),
      enabled: (query) => canRefreshWaveformJob(query.state.error),
      gcTime: 0,
      refetchOnWindowFocus: "always",
      refetchOnReconnect: "always",
    }),
};
