"use client";
import { useState } from "react";
import { useInfiniteQuery, useIsMutating } from "@tanstack/react-query";
import { ArrowRight, Bell, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";

import { notificationQueries, notificationQueryKeys } from "@/entities/notification";

import { getHttpErrorStatus } from "@/shared/api/http-errors";
import { adminPaths } from "@/shared/config/admin-routes";
import { cn } from "@/shared/lib/utils";
import { useConfirmNavigation } from "@/shared/model/navigation-confirmation";
import { Button } from "@/shared/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/shared/ui/sheet";

import { NotificationInbox } from "./notification-inbox";
import { useNotificationContext } from "./notification-provider";
export function NotificationBell() {
  const { accountId, suspended } = useNotificationContext();
  // 세션 확인 중에는 이전 계정의 시트와 조회 구독을 함께 내린다.
  if (suspended) return null;
  return <AccountNotificationBell accountId={accountId} />;
}

function AccountNotificationBell({ accountId }: { accountId: string }) {
  const router = useRouter();
  const confirmNavigation = useConfirmNavigation();
  const list = useInfiniteQuery(notificationQueries.list(accountId));
  const status = getHttpErrorStatus(list.error);
  const reading = useIsMutating({ mutationKey: notificationQueryKeys.read(accountId) }) > 0;
  const count = list.isError ? undefined : list.data?.pages[0]?.unreadCount;
  const label = count === undefined ? "알림" : `알림, 읽지 않은 알림 ${count}개`;
  const isHistory = usePathname() === adminPaths.notificationList;
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (value) void list.refetch();
      }}
    >
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-11 shrink-0 gap-1 px-1 has-[span]:w-auto has-[span]:min-w-11 md:size-8 md:has-[span]:min-w-8"
          title={label}
          aria-label={label}
        >
          <Bell className="size-5 md:size-4" aria-hidden="true" />
          {count ? (
            <span
              aria-hidden="true"
              className={cn(
                "bg-primary text-primary-foreground flex min-w-4 items-center justify-center rounded-full px-1 text-xs leading-4 font-semibold tabular-nums",
                isHistory && "max-md:hidden",
              )}
            >
              {count > 99 ? "99+" : count}
            </span>
          ) : null}
        </Button>
      </SheetTrigger>
      <SheetContent
        side="right"
        showCloseButton={false}
        className="bg-popover flex w-full flex-col gap-0 p-0 sm:max-w-md"
      >
        <SheetHeader className="flex-row items-center gap-1 pt-3 pr-3 pb-2 pl-5">
          <SheetTitle className="mr-auto text-lg">알림</SheetTitle>
          <SheetDescription className="sr-only">
            작업 결과와 놓친 알림을 확인합니다.
          </SheetDescription>
          {!isHistory && status !== 401 && status !== 403 && (
            <Button
              variant="ghost"
              size="sm"
              disabled={reading}
              className="max-md:min-h-11"
              onClick={() =>
                confirmNavigation(() => {
                  setOpen(false);
                  router.push(adminPaths.notificationList);
                })
              }
            >
              전체 내역
              <ArrowRight aria-hidden />
            </Button>
          )}
          <SheetClose asChild>
            <Button variant="ghost" size="icon" aria-label="알림 닫기" className="max-md:size-11">
              <X aria-hidden />
            </Button>
          </SheetClose>
        </SheetHeader>
        <NotificationInbox onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}
