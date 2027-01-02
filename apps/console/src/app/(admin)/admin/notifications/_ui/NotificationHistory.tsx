"use client";

import { useEffect, useRef } from "react";
import type { NotificationType } from "@oioi-bwg/contracts/notification";
import { CheckCheck, Settings, X } from "lucide-react";
import Link from "next/link";
import { Tabs } from "radix-ui";

import { getHttpErrorStatus } from "@/shared/api/http-errors";
import { useMediaQuery } from "@/shared/model/useMediaQuery";
import { Button } from "@/shared/ui/button";
import { FilterSelect, ListFilterSheet } from "@/shared/ui/list-filter-sheet";
import { FilterChips, ListHeader, ListResults, ListTab, ListTabs } from "@/shared/ui/list-layout";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/shared/ui/sheet";

import { useNotificationContext } from "../../../_ui/notification-provider";
import { BrowserNotificationSwitch } from "../../_ui/browser-notification-switch";
import { useNotificationHistory } from "../_model/use-notification-history";

import { NotificationTable } from "./NotificationTable";

const resultLabels = {
  all: "전체 작업 결과",
  WAVEFORM_SUCCEEDED: "파형 생성 성공",
  WAVEFORM_FAILED: "파형 생성 실패",
} satisfies Record<NotificationType | "all", string>;

export function NotificationHistory({ selectedId }: { selectedId?: string }) {
  const wide = useMediaQuery("(min-width: 768px)");
  const { accountId } = useNotificationContext();
  const history = useNotificationHistory(accountId, selectedId);
  const { actions, filters, query } = history;
  const panel = useRef<HTMLDivElement>(null);
  const pending = actions.pending;
  const hasResult = filters.result !== "all";
  const canReadAll = history.unreadCount > 0 && !query.isError;
  const scope = canReadAll ? (
    <p id="notification-read-scope" className="text-muted-foreground text-sm md:mr-2">
      계정 전체 안 읽은 알림 {history.unreadCount}개 · 필터 밖과 다른 페이지 포함
    </p>
  ) : null;
  const failure = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (document.activeElement !== document.body) return;
    if (actions.message) failure.current?.focus();
    else if ((filters.view === "unread" && actions.read) || actions.readAll) panel.current?.focus();
  }, [actions.read, actions.readAll, actions.message, filters.view]);

  const status = getHttpErrorStatus(query.error);
  if (status === 401 || status === 403) {
    return (
      <div role="alert" className="space-y-3 p-4 text-sm">
        <p>{status === 401 ? "로그인이 만료되었습니다." : "알림 내역을 볼 권한이 없습니다."}</p>
        <Button asChild>
          {status === 403 ? (
            <Link href="/" prefetch={false}>
              콘솔 첫 화면으로
            </Link>
          ) : (
            <a href="/admin-login">다시 로그인</a>
          )}
        </Button>
      </div>
    );
  }
  function refresh() {
    void query.refetch();
  }
  return (
    <section className="min-w-0 p-4 md:px-5 md:py-4">
      <div className="w-full space-y-3 md:space-y-4">
        <ListHeader
          title="알림 내역"
          compactOnMobile
          description="작업 결과와 놓친 알림을 확인합니다."
          action={
            !wide && (
              <Sheet>
                <SheetTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-11 md:hidden"
                    aria-label="알림 설정"
                  >
                    <Settings aria-hidden="true" className="size-5" />
                  </Button>
                </SheetTrigger>
                <SheetContent
                  side="bottom"
                  showCloseButton={false}
                  className="bg-popover max-h-dvh overflow-y-auto rounded-t-xl px-4 pt-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
                >
                  <SheetHeader className="p-0 pr-12 text-left">
                    <SheetTitle>알림 설정</SheetTitle>
                    <SheetDescription>
                      파형 작업이 끝나면 이 브라우저로 알림을 받습니다.
                    </SheetDescription>
                  </SheetHeader>
                  <SheetClose asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="absolute top-2 right-2 size-11"
                      aria-label="알림 설정 닫기"
                    >
                      <X aria-hidden="true" />
                    </Button>
                  </SheetClose>
                  <BrowserNotificationSwitch inSheet />
                </SheetContent>
              </Sheet>
            )
          }
        />
        <Tabs.Root
          value={filters.view}
          onValueChange={(value) => history.changeView(value as "all" | "unread")}
          className="space-y-3 md:space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-2 md:w-auto md:justify-start md:gap-3">
              <ListTabs aria-label="알림 모아보기">
                <ListTab value="all">{wide ? "전체 알림" : "전체"}</ListTab>
                <ListTab value="unread">
                  {wide ? "안 읽은 알림" : "안 읽음"}
                  {query.data && (
                    <span className="bg-card md:text-muted-foreground min-w-5 rounded px-1 text-center text-xs leading-5 tabular-nums md:bg-transparent md:px-0">
                      {history.unreadCount}
                    </span>
                  )}
                </ListTab>
              </ListTabs>
              <Select
                value={filters.result}
                onValueChange={(value) => history.changeResult(value as NotificationType | "all")}
              >
                <SelectTrigger
                  aria-label="작업 결과 필터"
                  className="hidden w-40 data-[size=default]:h-9 md:flex"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(resultLabels).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <ListFilterSheet
                id="notification-filters"
                urlBacked
                title="알림 필터"
                activeCount={filters.result === "all" ? 0 : 1}
                values={{ result: filters.result }}
                defaults={{ result: "all" as const }}
                onApply={({ result }) => history.changeResult(result)}
              >
                {({ control }) => (
                  <FilterSelect label="작업 결과" control={control} name={"result"}>
                    {Object.entries(resultLabels).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </FilterSelect>
                )}
              </ListFilterSheet>
            </div>
            {wide ? <BrowserNotificationSwitch /> : null}
          </div>
          {hasResult && (
            <FilterChips
              items={[
                {
                  label: resultLabels[filters.result],
                  onRemove: () => void history.changeResult("all"),
                },
              ]}
            />
          )}
          <Tabs.Content
            ref={panel}
            value={filters.view}
            className="focus-visible:outline-ring min-w-0 space-y-3"
          >
            <ListResults
              title="알림"
              count={query.data?.totalCount}
              onRefresh={query.isError || !query.data ? undefined : refresh}
              refreshing={query.isFetching}
              actions={
                <>
                  {wide && scope}
                  <Button
                    variant="outline"
                    className="max-md:min-h-11"
                    disabled={!canReadAll || pending}
                    aria-describedby={canReadAll ? "notification-read-scope" : undefined}
                    onClick={actions.markAll}
                  >
                    <CheckCheck aria-hidden className="size-4" />
                    모두 읽음
                  </Button>
                </>
              }
            />
            {!wide && scope}
            {actions.message && (
              <p
                ref={failure}
                tabIndex={-1}
                role="alert"
                className="text-destructive focus-visible:outline-ring text-sm"
              >
                {actions.message}
              </p>
            )}
            {query.isError && (
              <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
                <p>
                  {actions.latestReadAll && actions.latestReadAll > query.dataUpdatedAt
                    ? "모두 읽음은 적용됐지만 내역을 갱신하지 못했습니다."
                    : query.data
                      ? "알림을 갱신하지 못했습니다. 이전 결과를 표시합니다."
                      : "알림을 불러오지 못했습니다."}
                </p>
                <Button variant="secondary" size="sm" disabled={query.isFetching} onClick={refresh}>
                  다시 시도
                </Button>
              </div>
            )}
            {(!query.isError || query.data) && (
              <NotificationTable
                items={history.items}
                totalCount={history.totalCount}
                pagination={history.pagination}
                onPaginationChange={history.changePagination}
                onOpen={actions.open}
                pending={pending}
                loading={query.isPending}
                ready={!!query.data}
                hasFilter={filters.view !== "all" || hasResult}
              />
            )}
          </Tabs.Content>
        </Tabs.Root>
      </div>
    </section>
  );
}
