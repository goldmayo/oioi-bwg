"use client";

import type { Layout } from "react-grid-layout/core";
import { ArrowDown, ArrowUp } from "lucide-react";
import Link from "next/link";

import { useMediaQuery } from "@/shared/model/useMediaQuery";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/dialog";

import {
  type DashboardLayout,
  visibleDesktopLayout,
  type WidgetId,
  widgetLabels,
} from "../_model/dashboard-layout";

import { DashboardWidgetPosition } from "./dashboard-widget-position";

function ResetLayout({ onReset }: { onReset: () => void }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" className="px-3 max-md:h-11" variant="ghost">
          기본 배치
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false} role="alertdialog">
        <DialogHeader>
          <DialogTitle>기본 배치를 적용할까요?</DialogTitle>
          <DialogDescription className="break-keep">
            모든 위젯을 표시하고 데스크톱 위치와 크기, 모바일 순서를 기본값으로 되돌립니다. 배치를
            저장하기 전까지는 기존 저장본이 유지됩니다.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline" className="max-md:h-11">
              취소
            </Button>
          </DialogClose>
          <DialogClose asChild>
            <Button type="button" className="max-md:h-11" onClick={onReset}>
              기본 배치 적용
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function DashboardLayoutControls({
  layout,
  dirty,
  notice,
  returnHref,
  onToggle,
  onMove,
  onDesktopChange,
  onReset,
  onSave,
}: {
  layout: DashboardLayout;
  dirty: boolean;
  notice?: "saved" | "error";
  returnHref: string;
  onToggle: (id: WidgetId) => void;
  onMove: (from: number, to: number) => void;
  onDesktopChange: (next: Layout) => void;
  onReset: () => void;
  onSave: () => void;
}) {
  const desktop = useMediaQuery("(min-width: 1024px)");
  const items = desktop ? visibleDesktopLayout(layout) : [];
  const visible = desktop
    ? items.map(({ i }) => i)
    : layout.mobile.filter((id) => !layout.hidden.includes(id));
  const order = desktop ? [...visible, ...layout.hidden] : layout.mobile;

  return (
    <>
      <section
        className="border-border bg-card space-y-3 rounded-xl border p-4 lg:px-5"
        aria-label="위젯 배치 편집"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-baseline gap-3 text-base font-semibold">
            위젯 표시
            <span
              className="text-muted-foreground text-sm font-normal tabular-nums"
              aria-live="polite"
            >
              {visible.length} / {order.length}
            </span>
          </h2>
          <div className="ml-auto flex flex-wrap justify-end gap-2">
            <ResetLayout onReset={onReset} />
            <Button variant="outline" className="px-3 max-md:h-11" asChild>
              <Link
                href={returnHref}
                aria-label={dirty ? "취소하고 대시보드로 돌아가기" : "대시보드로 돌아가기"}
              >
                {dirty ? "취소" : "돌아가기"}
              </Link>
            </Button>
            <Button type="button" className="px-3 max-md:h-11" disabled={!dirty} onClick={onSave}>
              배치 저장
            </Button>
          </div>
        </div>
        {notice === "saved" && (
          <p role="status" className="text-sm">
            배치를 저장했습니다.
          </p>
        )}
        {notice === "error" && (
          <p role="alert" className="text-destructive text-sm break-keep">
            배치를 저장하지 못했습니다. 변경한 배치는 이 화면에 남아 있습니다. 브라우저 저장 설정을
            확인한 뒤 다시 저장해 주세요.
          </p>
        )}
        <p className="text-muted-foreground text-sm break-keep">
          표시 여부는 모든 화면에 적용됩니다.{" "}
          {desktop
            ? "너비 × 높이 버튼으로 위치와 크기를 입력합니다."
            : "화살표로 모바일 순서를 바꿉니다."}
        </p>
        <ul className="border-border grid gap-x-6 border-b lg:grid-cols-3 xl:grid-cols-4">
          {order.map((id) => {
            const index = visible.indexOf(id);
            const shown = index >= 0;
            return (
              <li
                key={id}
                className="border-border flex min-w-0 items-center justify-between gap-2 border-t py-1"
              >
                <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 text-sm break-keep">
                  <Checkbox
                    checked={shown}
                    disabled={shown && visible.length === 1}
                    onCheckedChange={() => onToggle(id)}
                  />
                  {widgetLabels[id]}
                </label>
                {!shown ? (
                  <span className="text-muted-foreground text-xs">숨김</span>
                ) : desktop ? (
                  <DashboardWidgetPosition
                    item={items[index]}
                    items={items}
                    onChange={onDesktopChange}
                  />
                ) : (
                  <div className="flex shrink-0">
                    {([-1, 1] as const).map((step) => {
                      const target = index + step;
                      const blocked = target < 0 || target >= visible.length;
                      const Arrow = step === -1 ? ArrowUp : ArrowDown;
                      return (
                        <Button
                          key={step}
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-11 aria-disabled:opacity-40"
                          aria-label={
                            widgetLabels[id] + (step === -1 ? " 위로 이동" : " 아래로 이동")
                          }
                          aria-disabled={blocked}
                          onClick={(event) => {
                            if (blocked) return;
                            const button = event.currentTarget;
                            onMove(index, target);
                            requestAnimationFrame(() => button.focus());
                          }}
                        >
                          <Arrow aria-hidden="true" />
                        </Button>
                      );
                    })}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <p className="text-muted-foreground text-xs">최소 1개는 표시해야 합니다.</p>
      </section>
      <div className="space-y-1">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold">{desktop ? "데스크톱 배치" : "모바일 순서"}</h2>
          <span className="text-muted-foreground text-xs" role="status">
            {dirty ? "저장 전 변경 있음" : "미리보기"}
          </span>
        </div>
        {desktop && (
          <p className="text-muted-foreground text-sm break-keep">
            제목을 끌어 이동하고 오른쪽 아래 모서리로 크기를 조절할 수 있습니다.
          </p>
        )}
      </div>
    </>
  );
}
