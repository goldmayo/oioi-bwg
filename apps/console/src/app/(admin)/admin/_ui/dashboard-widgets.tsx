"use client";

import { type CSSProperties, lazy, type ReactNode, Suspense } from "react";
import type { Layout } from "react-grid-layout/core";
import { GripHorizontal } from "lucide-react";

import { useMediaQuery } from "@/shared/model/useMediaQuery";

import {
  dashboardGrid,
  type DashboardLayout,
  defaultDashboardLayout,
  visibleDesktopLayout,
  type WidgetId,
  widgetLabels,
} from "../_model/dashboard-layout";

import styles from "./dashboard-widgets.module.css";

const DashboardGridEditor = lazy(() =>
  import("./dashboard-grid-editor").then((module) => ({ default: module.DashboardGridEditor })),
);

export function DashboardWidgets({
  layout,
  widgets,
  actions,
  editing,
  onDesktopChange,
}: {
  layout: DashboardLayout;
  widgets: Record<WidgetId, ReactNode>;
  actions: Partial<Record<WidgetId, ReactNode>>;
  editing: boolean;
  onDesktopChange: (items: Layout) => void;
}) {
  const desktop = useMediaQuery("(min-width: 1024px)");
  const visibleById = new Map(layout.desktop.map((item) => [item.i, item]));
  const items = desktop
    ? visibleDesktopLayout(layout)
    : layout.mobile.flatMap((id) => {
        const item = visibleById.get(id);
        return item && !layout.hidden.includes(id) ? [item] : [];
      });

  // 사용자가 옮기거나 크기를 바꾼 위젯은 저장한 좌표 그대로 독립적으로 배치한다.
  const grouped =
    !editing &&
    defaultDashboardLayout.desktop.slice(0, 3).every(({ i, x, y, w, h }, index) => {
      const item = items[index];
      return (
        item?.i === i &&
        (!desktop || (item.x === x && item.y === y && item.w === w && item.h === h))
      );
    });

  function renderWidget(id: WidgetId, draggable = false, inOverview = false) {
    const compact = !editing && (id === "summary" || id === "content" || id === "jobs");
    return (
      <div
        className={
          inOverview
            ? "flex h-full min-w-0 flex-col justify-center px-4 py-3 lg:py-0 xl:px-6"
            : "border-border bg-card flex h-full min-w-0 flex-col rounded-xl border"
        }
      >
        <header
          className={
            compact
              ? id === "summary"
                ? "sr-only"
                : inOverview
                  ? "mb-1"
                  : "px-4 pt-3"
              : draggable
                ? "border-border flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2"
                : "flex shrink-0 flex-wrap items-center justify-between gap-2 px-4 pt-4 pb-2"
          }
        >
          <div
            data-widget-grip={draggable ? "" : undefined}
            className={
              draggable
                ? "flex min-w-0 flex-1 cursor-grab items-center gap-2 py-1 active:cursor-grabbing"
                : undefined
            }
          >
            {draggable && <GripHorizontal className="size-4 shrink-0" aria-hidden="true" />}
            <h2
              id={"dashboard-widget-" + id}
              className={
                compact
                  ? "text-muted-foreground text-[13px] font-medium sm:text-sm"
                  : "min-w-0 text-base font-semibold break-keep"
              }
            >
              {compact && id === "content" ? "공개 중인 응원법" : widgetLabels[id]}
            </h2>
          </div>
          {actions[id]}
        </header>
        <div
          className={
            inOverview
              ? "min-w-0"
              : draggable
                ? "min-h-0 min-w-0 flex-1 overflow-auto px-4 pt-1 pb-4"
                : id === "summary"
                  ? "my-auto min-w-0 p-4"
                  : "min-w-0 px-4 pt-1 pb-4"
          }
          tabIndex={draggable ? 0 : undefined}
        >
          {widgets[id]}
        </div>
      </div>
    );
  }

  const staticGrid = (
    <div
      className="grid min-w-0 gap-(--widget-gap) lg:auto-rows-[minmax(var(--widget-row-height),auto)] lg:grid-cols-[repeat(var(--widget-columns),minmax(0,1fr))]"
      style={
        {
          "--widget-gap": dashboardGrid.margin[0] + "px",
          "--widget-row-height": dashboardGrid.rowHeight + "px",
          "--widget-columns": dashboardGrid.cols,
        } as CSSProperties
      }
    >
      {grouped && (
        <div className={styles.overview}>
          {items.slice(0, 3).map(({ i }) => (
            <div
              key={i}
              className="min-w-0"
              data-widget={i}
              role="region"
              aria-labelledby={"dashboard-widget-" + i}
            >
              {renderWidget(i, false, true)}
            </div>
          ))}
        </div>
      )}
      {items.slice(grouped ? 3 : 0).map(({ i, x, y, w, h }) => (
        <div
          key={i}
          data-widget={i}
          role="region"
          aria-labelledby={"dashboard-widget-" + i}
          className="min-w-0 lg:[grid-area:var(--widget-area)]"
          style={
            {
              "--widget-area": y + 1 + " / " + (x + 1) + " / span " + h + " / span " + w,
            } as CSSProperties
          }
        >
          {renderWidget(i)}
        </div>
      ))}
    </div>
  );

  if (editing && desktop) {
    return (
      <Suspense fallback={staticGrid}>
        <DashboardGridEditor layout={items} onChange={onDesktopChange}>
          {items.map(({ i }) => (
            <div key={i} data-widget={i} role="region" aria-labelledby={"dashboard-widget-" + i}>
              {renderWidget(i, true)}
            </div>
          ))}
        </DashboardGridEditor>
      </Suspense>
    );
  }

  return staticGrid;
}
