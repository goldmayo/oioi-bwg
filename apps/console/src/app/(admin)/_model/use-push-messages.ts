"use client";
import { useCallback, useEffect, useRef } from "react";
import { notificationPushSchema } from "@oioi-bwg/contracts/notification";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { notificationQueries, notificationQueryKeys } from "@/entities/notification";
import { waveformQueryKeys } from "@/entities/waveform";

import { useConfirmNavigation } from "@/shared/model/navigation-confirmation";

import { notificationReadOptions, readFailure } from "./use-notification-actions";

export function usePushMessages(accountId: string, suspended: boolean) {
  const router = useRouter();
  const confirmNavigation = useConfirmNavigation();
  const queryClient = useQueryClient();
  const { mutateAsync: read } = useMutation(notificationReadOptions(queryClient, accountId));
  const seen = useRef(new Set<string>());
  const lifetime = useRef<AbortController | null>(null);
  useEffect(() => {
    if (suspended) return;
    const current = new AbortController();
    lifetime.current = current;
    const ids = seen.current;
    return () => {
      current.abort();
      for (const id of ids) toast.dismiss(id);
      ids.clear();
    };
  }, [accountId, suspended]);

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
            onClick: () => {
              if (
                current.signal.aborted ||
                queryClient.isMutating({ mutationKey: notificationQueryKeys.read(accountId) })
              )
                return;
              void read(id)
                .then((result) => {
                  if (current.signal.aborted) return;
                  confirmNavigation(() => {
                    if (!current.signal.aborted) router.push(result.href);
                  });
                })
                .catch((error: unknown) => {
                  if (!current.signal.aborted) toast.error(readFailure(error));
                });
            },
          },
        });
      } catch {
        seen.current.delete(id);
      }
    },
    [accountId, confirmNavigation, queryClient, read, router],
  );
}
