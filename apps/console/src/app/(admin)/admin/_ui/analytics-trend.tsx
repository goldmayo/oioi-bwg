"use client";

import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
} from "react";
import type { AnalyticsReport } from "@oioi-bwg/contracts/analytics";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Curve,
  Line,
  ReferenceDot,
  ReferenceLine,
  useActiveTooltipLabel,
  useIsTooltipActive,
  XAxis,
  YAxis,
} from "recharts";

import { Button } from "@/shared/ui/button";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/shared/ui/chart";

import {
  type AnalyticsMetric,
  analyticsMetrics,
  analyticsNumber,
  analyticsSeries,
} from "../_lib/analytics";

import styles from "./analytics-trend.module.css";

const calendar = new Intl.DateTimeFormat("ko-KR", {
  month: "long",
  day: "numeric",
  weekday: "short",
  timeZone: "Asia/Seoul",
});
const TrendCursor = createContext<{ date?: string; select: (date: string) => void } | null>(null);

// 날짜만 공유한다. 요약과 추세의 수치는 각각 해당 보고서에서 읽는다.
export function TrendCursorProvider({ children }: { children: ReactNode }) {
  const [date, select] = useState<string>();
  const value = useMemo(() => ({ date, select }), [date]);
  return <TrendCursor.Provider value={value}>{children}</TrendCursor.Provider>;
}

function SyncCursor() {
  const active = useIsTooltipActive();
  const label = useActiveTooltipLabel();
  const select = useContext(TrendCursor)?.select;
  useEffect(() => {
    if (active && typeof label === "string") select?.(label);
  }, [active, label, select]);
  return null;
}

function useTrendSeries(report: AnalyticsReport, metric: AnalyticsMetric) {
  const date = useContext(TrendCursor)?.date;
  const series = useMemo(() => analyticsSeries(report, metric), [report, metric]);
  const selected =
    series.find((day) => day.date === date) ?? series.findLast((day) => day.value !== null);
  return { series, selected };
}

function Sparkline({ report, metric }: { report: AnalyticsReport; metric: AnalyticsMetric }) {
  const id = useId();
  const { series, selected } = useTrendSeries(report, metric);
  const points = useMemo(() => {
    const values = series.flatMap(({ value }) => (value === null ? [] : [value]));
    const low = Math.min(...values);
    const high = Math.max(...values);
    return series.flatMap(({ date, value }, i) =>
      value === null
        ? []
        : [
            {
              date,
              x: series.length > 1 ? 4 + (88 * i) / (series.length - 1) : 48,
              y: high === low ? 17 : 28 - (23 * (value - low)) / (high - low),
            },
          ],
    );
  }, [series]);
  const point = points.find(({ date }) => date === selected?.date);
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 96 34"
      className={styles.spark}
      style={{ color: `var(--dashboard-${metric})` }}
    >
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop stopColor="currentColor" stopOpacity={0.22} />
          <stop offset="1" stopColor="currentColor" stopOpacity={0} />
        </linearGradient>
      </defs>
      <Curve type="monotone" points={points} baseLine={33} fill={`url(#${id})`} />
      <Curve
        type="monotone"
        points={points}
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        fill="none"
      />
      {point && (
        <circle
          cx={point.x}
          cy={point.y}
          r={3.8}
          fill="currentColor"
          stroke="var(--card)"
          strokeWidth={1.5}
        />
      )}
    </svg>
  );
}

export function AnalyticsSummary({
  report,
  trend,
}: {
  report?: AnalyticsReport;
  trend?: AnalyticsReport;
}) {
  const matching =
    trend &&
    report &&
    trend.from === report.from &&
    trend.to === report.to &&
    trend.rows.length > 0;
  return (
    <dl className={styles.metrics}>
      {analyticsMetrics.map(({ key, title }) => (
        <div key={key}>
          <dt className="text-muted-foreground text-[13px] break-keep sm:text-sm">{title}</dt>
          <dd>
            <strong>{report ? analyticsNumber.format(report.totals[key]) : "—"}</strong>
            {matching && <Sparkline report={trend} metric={key} />}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function AnalyticsMetricPicker({
  metric,
  onChange,
}: {
  metric: AnalyticsMetric;
  onChange: (metric: AnalyticsMetric) => void;
}) {
  return (
    <div role="group" aria-label="추세 지표" className="bg-muted flex flex-wrap rounded-[10px] p-1">
      {analyticsMetrics.map(({ key, title }) => (
        <Button
          key={key}
          type="button"
          variant="ghost"
          size="sm"
          aria-pressed={key === metric}
          onClick={() => onChange(key)}
          style={key === metric ? { boxShadow: `inset 0 -2px var(--dashboard-${key})` } : undefined}
          className="text-muted-foreground focus-visible:outline-ring aria-pressed:bg-card aria-pressed:text-foreground min-h-10 px-2 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 active:opacity-75 aria-pressed:font-semibold md:min-h-8 md:px-3 md:text-[13px]"
        >
          {title}
        </Button>
      ))}
    </div>
  );
}

export function AnalyticsTrend({
  report,
  metric,
  onCurveReady,
}: {
  report: AnalyticsReport;
  metric: AnalyticsMetric;
  onCurveReady: (path: SVGPathElement | null) => void;
}) {
  const gradient = useId();
  const { series, selected } = useTrendSeries(report, metric);
  const title = analyticsMetrics.find(({ key }) => key === metric)?.title;
  const unit = metric === "users" ? "명" : "회";
  if (report.rows.length === 0 || !selected)
    return (
      <p className="text-muted-foreground min-h-48 py-8 text-sm">
        선택한 기간에 표시할 데이터가 없습니다.
      </p>
    );
  return (
    <figure aria-label="날짜별 이용 추세" className="flex flex-1 flex-col gap-3 tabular-nums">
      <figcaption
        className="flex flex-wrap items-baseline gap-x-3 text-sm"
        aria-live="polite"
        aria-atomic="true"
      >
        <time className="text-muted-foreground" dateTime={selected.date}>
          {calendar.format(Date.parse(selected.date))}
        </time>
        <strong className="text-xl font-semibold [overflow-wrap:anywhere] md:text-[26px]">
          <span className="sr-only">{title} </span>
          {selected.value === null ? "집계 없음" : analyticsNumber.format(selected.value) + unit}
        </strong>
      </figcaption>
      <ChartContainer
        config={{ value: { label: title, color: `var(--dashboard-${metric})` } }}
        className="focus-within:ring-ring aspect-auto h-44 w-full rounded-sm focus-within:ring-2 md:h-54"
      >
        <ComposedChart
          accessibilityLayer
          data={series}
          margin={{ top: 10, left: 0, right: 16, bottom: 2 }}
        >
          <defs>
            <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="var(--color-value)" stopOpacity={0.3} />
              <stop offset="1" stopColor="var(--color-value)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis
            tick={{ fill: "var(--muted-foreground)" }}
            dataKey="date"
            axisLine={false}
            tickLine={false}
            tickMargin={8}
            minTickGap={8}
            interval="preserveStartEnd"
            tickFormatter={(date: string) => date.slice(5).replace("-", ".")}
          />
          <YAxis
            tick={{ fill: "var(--muted-foreground)" }}
            width="auto"
            allowDecimals={false}
            axisLine={false}
            tickLine={false}
            tickMargin={10}
            tickCount={5}
            tickFormatter={(value: number) => analyticsNumber.format(value)}
          />
          <SyncCursor />
          <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
          <Area
            dataKey="value"
            type="monotone"
            fill={`url(#${gradient})`}
            fillOpacity={1}
            stroke="none"
            className={styles.curve}
            connectNulls
            tooltipType="none"
            activeDot={false}
            isAnimationActive={false}
          />
          <Line
            dataKey="value"
            type="monotone"
            stroke="var(--color-value)"
            strokeWidth={2.5}
            dot={
              series.length <= 14 || report.rows.length === 1
                ? { r: 3, strokeWidth: 2, fill: "var(--card)" }
                : false
            }
            activeDot={false}
            shape={<Curve className={styles.curve} pathRef={onCurveReady} />}
            connectNulls
            isAnimationActive={false}
          />
          <ReferenceLine x={selected.date} stroke="var(--color-value)" />
          {selected.value !== null && (
            <ReferenceDot
              x={selected.date}
              y={selected.value}
              r={6}
              fill="var(--color-value)"
              stroke="var(--card)"
              strokeWidth={2}
            />
          )}
        </ComposedChart>
      </ChartContainer>
      {series.some(({ value }) => value === null) && (
        <p className="text-muted-foreground text-xs">
          집계가 있는 날짜끼리 연결했습니다. 집계가 없는 날짜는 일별 수치에서 —로 표시합니다.
        </p>
      )}
      <details className="text-muted-foreground mt-auto border-t text-[13px]">
        <summary className="focus-visible:outline-ring flex min-h-11 cursor-pointer items-center justify-between outline-offset-2 after:me-2 after:size-2 after:rotate-45 after:border-r after:border-b focus-visible:outline-2 in-open:after:rotate-225">
          일별 수치 보기
        </summary>
        <div className="max-h-48 overflow-y-auto">
          <table className="w-full text-left">
            <thead className="bg-muted sticky top-0">
              <tr>
                <th scope="col" className="p-2">
                  날짜
                </th>
                <th scope="col" className="p-2 text-right">
                  {title} ({unit})
                </th>
              </tr>
            </thead>
            <tbody>
              {series.map(({ date, value }) => (
                <tr key={date}>
                  <td className="p-2">{date}</td>
                  <td className="text-foreground p-2 text-right">
                    {value === null ? "—" : analyticsNumber.format(value)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
