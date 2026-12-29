import type { ComponentProps, ReactNode } from "react";
import { RefreshCw, X } from "lucide-react";
import { Tabs } from "radix-ui";

import { cn } from "../lib/utils";

import { Button } from "./button";

export function ListHeader({
  title,
  description,
  action,
  views,
  compactOnMobile = false,
}: {
  title: string;
  description?: string;
  views?: ReactNode;
  action?: ReactNode;
  compactOnMobile?: boolean;
}) {
  return (
    <header
      className={cn(
        "flex flex-wrap items-center justify-between gap-2",
        compactOnMobile && "max-md:gap-1",
      )}
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">
        <h1 tabIndex={-1} className="text-foreground text-xl font-bold tracking-tight md:text-2xl">
          {title}
        </h1>
        {views}
        {description && (
          <p
            className={cn(
              "text-muted-foreground mt-2 basis-full text-sm leading-6 md:mt-1 md:leading-5",
              compactOnMobile && "max-md:hidden",
            )}
          >
            {description}
          </p>
        )}
      </div>
      {action}
    </header>
  );
}

export function ListResults({
  title,
  count,
  onRefresh,
  refreshing,
  actions,
}: {
  title: string;
  count?: number;
  onRefresh?: () => void;
  refreshing?: boolean;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      <h2 className="mr-auto flex items-center gap-2 text-base font-semibold tracking-tight">
        {title}
        {count !== undefined && (
          <span aria-live="polite" className="text-muted-foreground text-sm tabular-nums">
            {count.toLocaleString("ko-KR")}
          </span>
        )}
      </h2>
      {onRefresh && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          title="다시 조회"
          aria-label="다시 조회"
          disabled={refreshing}
          onClick={onRefresh}
        >
          <RefreshCw aria-hidden className={cn(refreshing && "motion-safe:animate-spin")} />
        </Button>
      )}
      {actions}
    </div>
  );
}

export function FilterChips({
  items,
  onClear,
  actions,
}: {
  items: readonly { label: string; onRemove: () => void }[];
  onClear?: () => void;
  actions?: ReactNode;
}) {
  if (!items.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="적용한 조건">
      {items.map(({ label, onRemove }) => (
        <Button
          key={label}
          type="button"
          variant="outline"
          size="sm"
          className="max-w-full text-xs md:h-7"
          onClick={onRemove}
          aria-label={label + " 해제"}
        >
          <span className="truncate">{label}</span>
          <X aria-hidden className="size-3!" />
        </Button>
      ))}
      {onClear && (
        <Button
          variant="ghost"
          type="button"
          size="sm"
          className="text-muted-foreground text-xs"
          onClick={onClear}
        >
          전체 해제
        </Button>
      )}
      {actions}
    </div>
  );
}

export function SelectionSummary({
  total,
  filtered,
  current,
}: {
  total: number;
  filtered: number;
  current: number;
}) {
  return (
    <span className="text-muted-foreground text-sm tabular-nums" role="status">
      <strong className="text-foreground whitespace-nowrap">{total}개 선택</strong> ·{" "}
      <span className="whitespace-nowrap">현재 페이지 {current}개</span> ·{" "}
      <span className="whitespace-nowrap">다른 페이지 {filtered - current}개</span> ·{" "}
      <span className="whitespace-nowrap">필터 밖 {total - filtered}개</span>
    </span>
  );
}

export function ListTabs({ className, ...props }: ComponentProps<typeof Tabs.List>) {
  return (
    <Tabs.List
      className={cn(
        "bg-muted inline-flex max-w-full items-center gap-1 rounded-md px-1 md:h-9 md:p-1",
        className,
      )}
      {...props}
    />
  );
}

export function ListTab({ className, ...props }: ComponentProps<typeof Tabs.Trigger>) {
  return (
    <Tabs.Trigger
      className={cn(
        "text-muted-foreground data-[state=active]:bg-card data-[state=active]:text-foreground focus-visible:outline-ring h-11 shrink-0 rounded px-2.5 md:h-7 md:px-3 text-sm font-medium whitespace-nowrap outline-none hover:text-foreground focus-visible:outline-2 flex items-center gap-2",
        className,
      )}
      {...props}
    />
  );
}
