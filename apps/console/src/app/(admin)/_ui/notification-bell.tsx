"use client";
import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { usePathname } from "next/navigation";

import { notificationQueries } from "@/entities/notification";

import { adminPaths } from "@/shared/config/admin-routes";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import {
  Sheet,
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
  const list = useInfiniteQuery(notificationQueries.list(accountId));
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
          className="relative size-11 shrink-0 md:size-8"
          title={label}
          aria-label={label}
        >
          <Bell className="size-5 md:size-4" aria-hidden="true" />
          {count ? (
            <span
              aria-hidden="true"
              className={cn(
                "bg-primary text-primary-foreground absolute top-0 right-0 flex min-w-4 items-center justify-center rounded-full px-1 text-xs leading-4 font-semibold tabular-nums",
                isHistory && "max-md:hidden",
              )}
            >
              {count > 99 ? "99+" : count}
            </span>
          ) : null}
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="bg-popover flex w-full flex-col gap-0 p-0 sm:max-w-md">
        <SheetHeader className="border-border border-b p-6 pr-12">
          <SheetTitle>알림</SheetTitle>
          <SheetDescription>작업 결과와 놓친 알림을 확인합니다.</SheetDescription>
        </SheetHeader>
        <NotificationInbox onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}
