"use client";

import { type ReactNode, useCallback, useRef, useState } from "react";
import type { Layout } from "react-grid-layout";

import { adminPaths } from "@/shared/config/admin-routes";
import { useFormLeaveConfirmation } from "@/shared/model/use-form-leave-confirmation";
import { Button } from "@/shared/ui/button";
import { UnsavedChangesDialog } from "@/shared/ui/unsaved-changes-dialog";

import {
  type DashboardLayout,
  defaultDashboardLayout,
  saveDashboardLayout,
  useSavedDashboardLayout,
  type WidgetId,
} from "../_model/dashboard-layout";
import { useDashboardAnalytics } from "../_model/use-dashboard-analytics";

import { AnalyticsRankedReport } from "./analytics-ranked-report";
import { AnalyticsStatus } from "./analytics-status";
import {
  AnalyticsMetricPicker,
  AnalyticsSummary,
  AnalyticsTrend,
  TrendCursorProvider,
} from "./analytics-trend";
import { DashboardHeader } from "./dashboard-header";
import { DashboardLayoutControls } from "./dashboard-layout-controls";
import { DashboardSkeleton } from "./dashboard-skeleton";
import { DashboardWidgets } from "./dashboard-widgets";

import styles from "./dashboard-widgets.module.css";

export function DashboardAnalytics({
  accountId,
  content,
  jobs,
  editing,
}: {
  accountId: string;
  content: ReactNode;
  jobs: ReactNode;
  editing: boolean;
}) {
  const saved = useSavedDashboardLayout(accountId);
  const [draft, setDraft] = useState<DashboardLayout>();
  const [notice, setNotice] = useState<"saved" | "error">();
  const layout = draft ?? saved ?? defaultDashboardLayout;
  const state = useDashboardAnalytics(
    accountId,
    saved === undefined ? defaultDashboardLayout.mobile : layout.hidden,
  );
  const [summary, trend, pages, traffic, devices, browsers] = state.reports;
  const hasShownTrend = useRef(false);
  const revealTrend = useCallback((path: SVGPathElement | null) => {
    if (!path?.getAttribute("d") || hasShownTrend.current) return;
    const chart = path.closest("[data-chart]");
    if (!chart) return;

    hasShownTrend.current = true;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!("registerProperty" in CSS)) return;

    // Recharts can replace the path while it measures the axes. Animate its stable container.
    chart.animate([{ "--analytics-trend-reveal": "100%" }, { "--analytics-trend-reveal": "0%" }], {
      duration: 320,
    });
  }, []);
  const leave = useFormLeaveConfirmation(editing && !!draft);
  const summaryTotals = layout.hidden.includes("summary") ? undefined : summary.data?.totals;

  function update(next: DashboardLayout) {
    setDraft(next);
    setNotice(undefined);
  }

  function updateDesktop(items: Layout) {
    const changes = new Map(items.map(({ i, x, y, w, h }) => [i, { x, y, w, h }]));
    update({
      ...layout,
      desktop: layout.desktop.map((item) => ({ ...item, ...changes.get(item.i) })),
    });
  }

  function toggle(id: WidgetId) {
    const hidden = layout.hidden.includes(id)
      ? layout.hidden.filter((item) => item !== id)
      : [...layout.hidden, id];
    update({ ...layout, hidden });
  }

  function moveMobile(from: number, to: number) {
    const mobile = [...layout.mobile];
    const visible = mobile.filter((id) => !layout.hidden.includes(id));
    const source = mobile.indexOf(visible[from]);
    const target = mobile.indexOf(visible[to]);
    [mobile[source], mobile[target]] = [mobile[target], mobile[source]];
    update({ ...layout, mobile });
  }

  function save() {
    try {
      saveDashboardLayout(accountId, layout);
      setDraft(undefined);
      setNotice("saved");
    } catch {
      setNotice("error");
    }
  }

  const widgets = {
    content,
    jobs,
    summary: (
      <>
        {!summary.data && summary.isPending ? (
          <DashboardSkeleton variant="summary" />
        ) : (
          <AnalyticsSummary
            report={summary.data}
            trend={
              layout.hidden.includes("trend") || trend.isError || summary.isError
                ? undefined
                : trend.data
            }
          />
        )}
        <AnalyticsStatus title="방문 요약" query={summary} />
      </>
    ),
    trend: (
      <div className="flex flex-1 flex-col gap-2 [&>:empty]:hidden">
        {!trend.data && trend.isPending && <DashboardSkeleton variant="chart" />}
        {trend.data && (
          <AnalyticsTrend report={trend.data} metric={state.metric} onCurveReady={revealTrend} />
        )}
        <AnalyticsStatus title="일별 추세" query={trend} />
      </div>
    ),
    pages: (
      <AnalyticsRankedReport
        title="페이지별 조회수"
        query={pages}
        metric="views"
        summaryTotal={summaryTotals?.views}
      />
    ),
    traffic: (
      <AnalyticsRankedReport
        title="유입 경로"
        description="세션 수"
        query={traffic}
        metric="sessions"
        summaryTotal={summaryTotals?.sessions}
      />
    ),
    devices: (
      <AnalyticsRankedReport title="기기별 활성 사용자" query={devices} metric="users" share />
    ),
    browsers: (
      <AnalyticsRankedReport title="브라우저별 활성 사용자" query={browsers} metric="users" share />
    ),
  };

  return (
    <section className={styles.dashboard}>
      <DashboardHeader editing={editing} state={state} />
      {editing && (
        <DashboardLayoutControls
          returnHref={adminPaths.dashboard + state.rangeSearch}
          onDesktopChange={updateDesktop}
          layout={layout}
          dirty={!!draft}
          notice={notice}
          onToggle={toggle}
          onMove={moveMobile}
          onReset={() => update(defaultDashboardLayout)}
          onSave={save}
        />
      )}
      <UnsavedChangesDialog open={leave.open} onStay={leave.stay} onLeave={leave.leave} />
      <TrendCursorProvider key={state.range.from + "/" + state.range.to}>
        <DashboardWidgets
          actions={{
            traffic: (
              <div
                role="group"
                aria-label="유입 경로 구분"
                className="bg-muted flex rounded-[10px] p-1"
              >
                {(["sources", "channels"] as const).map((value) => (
                  <Button
                    key={value}
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground min-h-10 px-2 text-xs active:opacity-75 aria-pressed:font-semibold md:min-h-8 md:px-3 md:text-[13px]"
                    aria-pressed={state.traffic === value}
                    onClick={() => state.setTraffic(value)}
                  >
                    {value === "sources" ? "소스/매체" : "채널"}
                  </Button>
                ))}
              </div>
            ),
            trend: <AnalyticsMetricPicker metric={state.metric} onChange={state.setMetric} />,
          }}
          layout={layout}
          widgets={widgets}
          editing={editing}
          onDesktopChange={updateDesktop}
        />
      </TrendCursorProvider>
      {!editing && state.visibleReports.length > 0 && (
        <p className="text-muted-foreground text-xs">
          기간과 새로고침은 표시 중인 방문 통계에만 적용됩니다.
        </p>
      )}
    </section>
  );
}
