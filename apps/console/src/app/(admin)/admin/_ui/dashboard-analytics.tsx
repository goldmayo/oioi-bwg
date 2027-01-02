"use client";

import { type ReactNode, useCallback, useRef, useState } from "react";
import type { Layout } from "react-grid-layout";

import { useFormLeaveConfirmation } from "@/shared/model/use-form-leave-confirmation";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { UnsavedChangesDialog } from "@/shared/ui/unsaved-changes-dialog";

import { type AnalyticsMetric, analyticsMetrics, analyticsNumber } from "../_lib/analytics";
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
import { AnalyticsTrend } from "./analytics-trend";
import { DashboardHeader } from "./dashboard-header";
import { DashboardLayoutControls } from "./dashboard-layout-controls";
import { DashboardSkeleton } from "./dashboard-skeleton";
import { DashboardWidgets } from "./dashboard-widgets";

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
          <dl className="divide-border grid grid-cols-3 divide-x">
            {analyticsMetrics.map(({ key, title }) => (
              <div
                key={key}
                className="flex min-w-0 flex-col justify-between ps-3 pe-2 first:ps-0 last:pe-0 lg:ps-4 lg:pe-3"
              >
                <dt className="text-muted-foreground text-xs break-keep">{title}</dt>
                <dd className="mt-1 text-xl font-semibold [overflow-wrap:anywhere] tabular-nums">
                  {summary.data ? analyticsNumber.format(summary.data.totals[key]) : "—"}
                </dd>
              </div>
            ))}
          </dl>
        )}
        <AnalyticsStatus title="방문 요약" query={summary} />
      </>
    ),
    trend: (
      <div className="space-y-3">
        <Select
          value={state.metric}
          onValueChange={(value) => state.setMetric(value as AnalyticsMetric)}
        >
          <SelectTrigger aria-label="추세 지표" size="sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {analyticsMetrics.map(({ key, title }) => (
              <SelectItem key={key} value={key}>
                {title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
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
        description="조회수 상위 페이지"
        query={pages}
        metric="views"
        summaryTotal={summaryTotals?.views}
      />
    ),
    traffic: (
      <AnalyticsRankedReport
        title="유입 경로"
        description={state.traffic === "channels" ? "채널별 세션 수" : "소스/매체별 세션 수"}
        query={traffic}
        metric="sessions"
        summaryTotal={summaryTotals?.sessions}
        action={
          <Select
            value={state.traffic}
            onValueChange={(value) => state.setTraffic(value as "channels" | "sources")}
          >
            <SelectTrigger aria-label="유입 경로 구분" size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="sources">소스/매체별</SelectItem>
              <SelectItem value="channels">채널별</SelectItem>
            </SelectContent>
          </Select>
        }
      />
    ),
    devices: (
      <AnalyticsRankedReport
        title="기기별 활성 사용자"
        description="표시된 항목의 활성 사용자 집계"
        query={devices}
        metric="users"
        share
      />
    ),
    browsers: (
      <AnalyticsRankedReport
        title="브라우저별 활성 사용자"
        description="표시된 항목의 활성 사용자 집계"
        query={browsers}
        metric="users"
        share
      />
    ),
  };

  return (
    <section className="min-w-0 space-y-4 p-4 md:p-5 lg:space-y-5 xl:px-8 xl:py-7">
      <DashboardHeader editing={editing} state={state} />
      {editing && (
        <DashboardLayoutControls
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
      <DashboardWidgets
        layout={layout}
        widgets={widgets}
        editing={editing}
        onDesktopChange={updateDesktop}
      />
      {!editing && state.visibleReports.length > 0 && (
        <p className="text-muted-foreground text-xs">
          기간과 새로고침은 표시 중인 방문 통계에만 적용됩니다.
        </p>
      )}
    </section>
  );
}
