"use client";
import { useEffect, useRef } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Bell, CheckCheck, ChevronRight, CircleCheckBig, CircleX, Loader2 } from "lucide-react";

import { notificationQueries } from "@/entities/notification";

import { getHttpErrorStatus } from "@/shared/api/http-errors";
import { Button } from "@/shared/ui/button";

import { formatNotificationTime } from "../_lib/notification-time";
import { useNotificationActions } from "../_model/use-notification-actions";

import { InboxPushControl } from "./inbox-push-control";
import { useNotificationContext } from "./notification-provider";

export function NotificationInbox({
  onNavigate,
  selectedId,
}: {
  onNavigate?: () => void;
  selectedId?: string;
}) {
  const { accountId } = useNotificationContext();
  const list = useInfiniteQuery(notificationQueries.list(accountId));
  const { open, markAll, message, pending, latestReadAll } = useNotificationActions(accountId, {
    selectedId,
    onNavigate,
  });
  const status = getHttpErrorStatus(list.error);
  const denied = status === 401 || status === 403;
  const count = list.isError ? undefined : list.data?.pages[0]?.unreadCount;
  const alert = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (message) alert.current?.focus();
  }, [message]);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-border flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b px-5 pb-3">
        <span className="text-foreground text-sm font-medium tabular-nums">
          {count == null ? "알림 내역" : `읽지 않은 알림 ${count}개`}
        </span>
        <Button
          variant="ghost"
          size="sm"
          className="max-md:min-h-11"
          disabled={!count || pending}
          aria-describedby={count ? "inbox-read-scope" : undefined}
          onClick={markAll}
        >
          <CheckCheck aria-hidden="true" size={16} />
          모두 읽음
        </Button>
        {count ? (
          <p id="inbox-read-scope" className="text-muted-foreground w-full text-xs leading-5">
            모두 읽음은 필터 밖과 이전 알림을 포함해 이 계정 전체에 적용됩니다.
          </p>
        ) : null}
      </div>
      {message && (
        <p
          ref={alert}
          tabIndex={-1}
          role="alert"
          className="text-destructive focus-visible:outline-ring px-5 py-3 text-sm"
        >
          {message}
        </p>
      )}
      {list.isError && !denied && !list.isFetchNextPageError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
          <p>
            {latestReadAll && latestReadAll > list.dataUpdatedAt
              ? "모두 읽음은 적용됐지만 내역을 갱신하지 못했습니다."
              : list.data
                ? "알림을 갱신하지 못했습니다. 이전 결과를 표시합니다."
                : "알림을 불러오지 못했습니다."}
          </p>
          <Button variant="outline" disabled={list.isFetching} onClick={() => void list.refetch()}>
            다시 시도
          </Button>
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto" aria-busy={list.isFetching}>
        {denied ? (
          <p role="alert" className="p-5 text-sm">
            {status === 403 ? "알림 내역을 볼 권한이 없습니다." : "로그인 상태를 확인해 주세요."}
          </p>
        ) : list.isPending ? (
          <div
            role="status"
            className="text-muted-foreground flex justify-center gap-2 p-8 text-sm"
          >
            <Loader2 className="motion-safe:animate-spin" size={16} />
            알림을 불러오고 있습니다.
          </div>
        ) : !list.data ? null : list.data.pages[0]?.items.length === 0 ? (
          <div className="text-muted-foreground px-6 py-16 text-center">
            <Bell className="mx-auto mb-4 size-8" aria-hidden="true" />
            <p className="text-foreground font-medium">아직 알림이 없습니다.</p>
            <p className="mt-2 text-sm">진행한 작업의 결과를 여기에서 확인할 수 있습니다.</p>
          </div>
        ) : (
          <ul className="divide-border divide-y">
            {list.data?.pages
              .flatMap((page) => page.items)
              .map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="hover:bg-accent/50 active:bg-accent focus-visible:ring-ring flex w-full items-start gap-3 px-5 py-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset disabled:opacity-60"
                    disabled={pending}
                    onClick={() => open(item.id)}
                  >
                    <span
                      className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${item.type === "WAVEFORM_FAILED" ? "bg-destructive/10 text-destructive" : "bg-success/10 text-success"}`}
                      aria-hidden="true"
                    >
                      {item.type === "WAVEFORM_FAILED" ? (
                        <CircleX size={18} />
                      ) : (
                        <CircleCheckBig size={18} />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block text-sm leading-5 [overflow-wrap:anywhere] break-keep ${item.readAt ? "text-muted-foreground" : "text-foreground font-semibold"}`}
                      >
                        {item.title}
                      </span>
                      <time
                        dateTime={item.createdAt}
                        className="text-muted-foreground mt-1 block text-xs tabular-nums"
                      >
                        {formatNotificationTime(item.createdAt)}
                      </time>
                    </span>
                    <span className="sr-only">{item.readAt ? "읽음" : "읽지 않음"}</span>
                    <span
                      className={`mt-1.5 size-2 shrink-0 rounded-full ${item.readAt ? "bg-transparent" : "bg-primary"}`}
                      aria-hidden="true"
                    />
                    <ChevronRight
                      className="text-muted-foreground mt-0.5 size-4 shrink-0"
                      aria-hidden="true"
                    />
                  </button>
                </li>
              ))}
          </ul>
        )}
        {!denied && list.hasNextPage ? (
          <div className="space-y-2 p-4">
            {list.isFetchNextPageError && (
              <p role="alert" className="text-destructive text-sm">
                이전 알림을 불러오지 못했습니다.
              </p>
            )}
            <Button
              variant="outline"
              className="w-full max-md:min-h-11"
              disabled={list.isFetching || pending}
              onClick={() => {
                void list.fetchNextPage();
              }}
            >
              {list.isFetchingNextPage
                ? "불러오는 중…"
                : list.isFetchNextPageError
                  ? "이전 알림 다시 불러오기"
                  : "이전 알림 더 보기"}
            </Button>
          </div>
        ) : null}
      </div>
      <div className="border-border bg-muted/30 border-t px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <InboxPushControl />
      </div>
    </div>
  );
}
