"use client";
import { useCallback, useEffect, useRef } from "react";
import { notificationPushSchema } from "@oioi-bwg/contracts/notification";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { notificationQueries, notificationQueryKeys } from "@/entities/notification";
import { waveformQueryKeys } from "@/entities/waveform";

import { useConfirmNavigation } from "@/shared/model/navigation-confirmation";

import { notificationClick } from "../_lib/notification-click";

import { notificationReadOptions, readFailure } from "./use-notification-actions";

export function usePushMessages(accountId: string, suspended: boolean) {
  const router = useRouter();
  const confirmNavigation = useConfirmNavigation();
  const queryClient = useQueryClient();
  const { mutateAsync: read } = useMutation(notificationReadOptions(queryClient, accountId));
  const seen = useRef(new Set<string>());
  const lifetime = useRef<AbortController | null>(null);
  const open = useCallback(
    async (id: string, signal: AbortSignal) => {
      if (signal.aborted || new URLSearchParams(location.search).get("notificationId") === id)
        return;
      const pending = queryClient.getMutationCache().find({
        mutationKey: notificationQueryKeys.read(accountId),
        exact: false, // 계정 전체 읽음도 포함한다.
        status: "pending",
      });
      if (pending) {
        if (pending.state.variables !== id)
          toast.info("읽음 처리 중입니다. 잠시 후 알림함에서 결과를 확인해 주세요.");
        return;
      }
      try {
        // 현재 계정의 알림으로 확인한 서버 응답만 이동에 사용한다.
        const result = await read(id);
        if (signal.aborted) return;
        confirmNavigation(() => {
          if (!signal.aborted) router.push(result.href);
        });
      } catch (error) {
        if (!signal.aborted) toast.error(readFailure(error));
      }
    },
    [accountId, confirmNavigation, queryClient, read, router],
  );
  useEffect(() => {
    if (suspended) return;
    const current = new AbortController();
    lifetime.current = current;
    const ids = seen.current;
    const worker = navigator.serviceWorker;
    function onClick(event: MessageEvent<unknown>) {
      const port = event.ports[0];
      if (
        !port ||
        !worker.controller ||
        event.source !== worker.controller ||
        event.origin !== location.origin ||
        event.data !== notificationClick
      )
        return;
      port.onmessage = (message: MessageEvent<unknown>) => {
        port.close();
        const parsed = notificationPushSchema.safeParse(message.data);
        if (parsed.success) void open(parsed.data.notificationId, current.signal);
      };
      port.postMessage(true);
    }
    worker?.addEventListener("message", onClick);
    return () => {
      worker?.removeEventListener("message", onClick);
      current.abort();
      for (const id of ids) toast.dismiss(id);
      ids.clear();
    };
  }, [accountId, suspended, open]);

  return useCallback(
    async (payload: unknown) => {
      const current = lifetime.current;
      if (!current || current.signal.aborted) return;
      const data =
        typeof payload === "object" && payload !== null && "data" in payload
          ? payload.data
          : undefined;
      const parsed = notificationPushSchema.safeParse(data);
      if (!parsed.success) return;
      const id = parsed.data.notificationId;
      if (seen.current.has(id)) return;
      seen.current.add(id);
      try {
        const [, item] = await Promise.all([
          queryClient.invalidateQueries({ queryKey: notificationQueryKeys.all(accountId) }),
          queryClient.fetchQuery(notificationQueries.detail(accountId, id)),
        ]);
        await queryClient.invalidateQueries({ queryKey: waveformQueryKeys.all(accountId) });
        if (
          current.signal.aborted ||
          item.readAt ||
          document.visibilityState !== "visible" ||
          !document.hasFocus() ||
          new URLSearchParams(location.search).get("notificationId") === id
        )
          return;
        const show = item.type === "WAVEFORM_SUCCEEDED" ? toast.success : toast.error;
        show(item.title, {
          id,
          action: {
            label: "결과 보기",
            onClick: () => void open(id, current.signal),
          },
        });
      } catch {
        seen.current.delete(id);
      }
    },
    [accountId, queryClient, open],
  );
}
