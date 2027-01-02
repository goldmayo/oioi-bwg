"use client";

import { useEffect } from "react";
import {
  type QueryClient,
  useIsMutating,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useRouter } from "next/navigation";

import {
  notificationQueries,
  notificationQueryKeys,
  readAllNotifications,
  readNotification,
} from "@/entities/notification";

import { ApiError, getHttpErrorStatus, isMutationOutcomeUnknown } from "@/shared/api/http-errors";
import { useConfirmNavigation } from "@/shared/model/navigation-confirmation";

export function readFailure(error: unknown) {
  const status = getHttpErrorStatus(error);
  if (status === 401) return "로그인 상태를 확인한 뒤 알림을 다시 열어 주세요.";
  if (status === 403) return "읽음 처리가 거절됐습니다. 알림을 볼 권한을 확인해 주세요.";
  if (status === 404) return "알림을 찾을 수 없습니다. 최신 내역을 확인해 주세요.";
  if (status === 429) {
    const seconds = error instanceof ApiError && error.retryAfterSeconds;
    return `요청이 너무 많습니다. ${seconds ? `${seconds}초` : "잠시"} 후 다시 시도해 주세요.`;
  }
  return isMutationOutcomeUnknown(error)
    ? "읽음 처리 결과를 확인하지 못했습니다. 내역에서 현재 읽음 상태를 확인해 주세요."
    : "읽음 처리를 완료하지 못했습니다. 알림을 다시 확인해 주세요.";
}

export function notificationReadOptions(client: QueryClient, accountId: string) {
  const refresh = () =>
    client.invalidateQueries({ queryKey: notificationQueryKeys.all(accountId) });
  return {
    mutationKey: notificationQueryKeys.read(accountId),
    mutationFn: readNotification,
    meta: { skipGlobalError: true },
    networkMode: "always" as const,
    onSuccess: refresh,
    onError: (error: unknown) => {
      if (isMutationOutcomeUnknown(error) || getHttpErrorStatus(error) === 404) return refresh();
    },
  };
}

export function useNotificationActions(
  accountId: string,
  options: { selectedId?: string; onNavigate?: () => void } = {},
) {
  const client = useQueryClient();
  const router = useRouter();
  const confirmNavigation = useConfirmNavigation();
  const common = notificationReadOptions(client, accountId);
  const { mutationKey } = common;
  const pending = useIsMutating({ mutationKey }) > 0;
  // 시트와 내역 어느 쪽에서 실행했든 같은 계정의 마지막 성공만 공유한다.
  const latestReadAll = useMutationState({
    filters: { mutationKey: notificationQueryKeys.readAll(accountId), status: "success" },
    select: (mutation) => mutation.state.submittedAt,
  }).at(-1);
  const read = useMutation(common);
  const all = useMutation({
    ...common,
    mutationKey: notificationQueryKeys.readAll(accountId),
    mutationFn: readAllNotifications,
  });
  const selected = useQuery({
    ...notificationQueries.detail(accountId, options.selectedId ?? ""),
    enabled: Boolean(options.selectedId),
  });

  const open = (id: string) => {
    if (client.isMutating({ mutationKey })) return;
    all.reset();
    read.mutate(id, {
      onSuccess: (item) =>
        confirmNavigation(() => {
          options.onNavigate?.();
          router.push(item.href);
        }),
    });
  };
  const markAll = () => {
    if (client.isMutating({ mutationKey })) return;
    read.reset();
    all.mutate();
  };
  const { mutate: markRead } = read;
  useEffect(() => {
    const item = selected.data;
    if (!item || !selected.isSuccess || selected.isFetching || pending) return;
    // 세션 재확인으로 목록을 다시 마운트해도 이미 선택한 링크를 재실행하지 않는다.
    const url = new URL(location.href);
    if (url.searchParams.get("notificationId") !== item.id) return;
    url.searchParams.delete("notificationId");
    history.replaceState(null, "", url);
    markRead(item.id, {
      onSuccess: (result) => confirmNavigation(() => router.replace(result.href)),
    });
  }, [
    confirmNavigation,
    markRead,
    router,
    selected.data,
    selected.isSuccess,
    selected.isFetching,
    pending,
  ]);
  const failure = read.error ?? all.error;
  const message = failure
    ? readFailure(failure)
    : selected.isError && options.selectedId
      ? getHttpErrorStatus(selected.error) === 404
        ? "알림을 찾을 수 없습니다. 아래 내역을 확인해 주세요."
        : "선택한 알림을 불러오지 못했습니다. 아래 내역을 확인해 주세요."
      : null;
  return {
    pending,
    open,
    markAll,
    message,
    read: read.isSuccess,
    readAll: all.isSuccess,
    latestReadAll,
  };
}
