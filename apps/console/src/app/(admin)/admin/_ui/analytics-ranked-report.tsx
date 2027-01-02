"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";

import {
  type AnalyticsMetric,
  analyticsNumber,
  analyticsPercent,
  analyticsShare,
} from "../_lib/analytics";
import type { AnalyticsResult } from "../_model/use-dashboard-analytics";

import { AnalyticsStatus } from "./analytics-status";
import { DashboardSkeleton } from "./dashboard-skeleton";

import styles from "./analytics-ranked-report.module.css";

const deviceLabels = new Map([
  ["mobile", "모바일"],
  ["desktop", "데스크톱"],
  ["tablet", "태블릿"],
  ["(not set)", "알 수 없음"],
]);

const maxBarRows = 8;
const maxSlices = 5;

type RankedRow = { id: string; label: string; count: number };

function percentage(count: number, total: number) {
  const ratio = analyticsShare(count, total);
  return ratio === null ? "—" : analyticsPercent.format(ratio);
}

function AnalyticsBars({ rows, metric }: { rows: RankedRow[]; metric: AnalyticsMetric }) {
  const max = Math.max(...rows.map(({ count }) => count), 1);
  return (
    <ol className={styles.ranks} data-metric={metric} aria-label="상위 항목">
      {rows.map(({ id, label, count }, index) => (
        <li key={id}>
          <span className="text-muted-foreground text-right text-xs" aria-hidden="true">
            {index + 1}
          </span>
          <span className="line-clamp-2 wrap-anywhere" title={label}>
            {label}
          </span>
          <strong className="text-right font-semibold">{analyticsNumber.format(count)}</strong>
          <div aria-hidden="true" className={styles.track}>
            <div style={{ width: `${(count / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ol>
  );
}

function donutSlices(rows: RankedRow[]) {
  const positive = rows.filter(({ count }) => count > 0);
  if (positive.length <= maxSlices) return positive;
  const remaining = positive.slice(maxSlices - 1);
  return [
    ...positive.slice(0, maxSlices - 1),
    {
      id: "remaining",
      label: `그 외 ${remaining.length}개 항목`,
      count: remaining.reduce((sum, row) => sum + row.count, 0),
    },
  ];
}

function AnalyticsDonut({ rows, total }: { rows: RankedRow[]; total: number }) {
  const [selectedId, setSelectedId] = useState<string>();
  const slices = donutSlices(rows).map((row) => ({
    ...row,
    amount: `${analyticsNumber.format(row.count)}명`,
    ratio: row.id === "remaining" ? "합계" : percentage(row.count, total),
  }));
  const selected = slices.find(({ id }) => id === selectedId) ?? slices[0];
  if (!selected)
    return <p className="text-muted-foreground text-sm">표시된 항목의 활성 사용자는 0명입니다.</p>;

  // 한 사용자가 여러 항목에 포함될 수 있다. 원의 각도만 표시 항목 합계를 분모로 쓴다.
  const sum = slices.reduce((acc, { count }) => acc + count, 0);
  return (
    <figure className={styles.distribution} aria-label="표시된 항목의 활성 사용자 집계 구성">
      <div className={styles.wheel} aria-hidden="true">
        <svg viewBox="0 0 160 160" fill="none">
          {slices.map(({ id, label, count, amount }, index) => {
            const size = (count / sum) * 100;
            const start =
              (slices.slice(0, index).reduce((acc, row) => acc + row.count, 0) / sum) * 100;
            const gap = slices.length > 1 ? Math.min(0.64, size / 10) : 0;
            return (
              <circle
                key={id}
                cx="80"
                cy="80"
                r="67"
                stroke={`var(--slice-${index})`}
                strokeWidth={selected.id === id ? 22 : 17}
                pathLength="100"
                strokeDasharray={`${size - gap} 100`}
                strokeDashoffset={-start - gap / 2}
              >
                <title>{`${label} ${amount}`}</title>
              </circle>
            );
          })}
        </svg>
        <div>
          <span className="text-muted-foreground line-clamp-2 wrap-anywhere">{selected.label}</span>
          <strong>{selected.ratio}</strong>
        </div>
      </div>
      <figcaption className="min-w-0">
        {slices.map(({ id, label, amount, ratio }, index) => (
          <button
            key={id}
            type="button"
            aria-label={`${label} ${amount} ${ratio}`}
            aria-pressed={selected.id === id}
            className={styles.legend}
            onClick={() => setSelectedId(id)}
          >
            <span
              aria-hidden="true"
              className="size-2.5 rounded-xs"
              style={{ background: `var(--slice-${index})` }}
            />
            <span className="wrap-anywhere">{label}</span>
            <span>{amount}</span>
            <strong>{ratio}</strong>
          </button>
        ))}
      </figcaption>
    </figure>
  );
}

export function AnalyticsRankedReport({
  title,
  description,
  query,
  metric,
  summaryTotal,
  share = false,
}: {
  title: string;
  description?: string;
  query: AnalyticsResult;
  metric: AnalyticsMetric;
  summaryTotal?: number;
  share?: boolean;
}) {
  const report = query.data;
  const total = report?.totals[metric] ?? 0;
  const rows = (report?.rows ?? []).map((row) => ({
    id: `row:${row.label}`,
    label: report?.report === "devices" ? (deviceLabels.get(row.label) ?? row.label) : row.label,
    count: row[metric],
  }));
  return (
    <div aria-busy={query.isFetching} className={styles.report}>
      {description && <p className="text-muted-foreground text-xs">{description}</p>}
      {!report && query.isPending && <DashboardSkeleton variant={share ? "donut" : "rows"} />}
      {!share && report && total !== summaryTotal && (
        <p className="text-2xl font-semibold" aria-label="기간 전체 집계">
          {analyticsNumber.format(total)}
        </p>
      )}
      {report && rows.length === 0 && (
        <p className="text-muted-foreground text-sm">선택한 기간에 표시할 데이터가 없습니다.</p>
      )}
      {report && rows.length > 0 && (
        <>
          {share ? (
            <AnalyticsDonut key={`${report.from}:${report.to}`} rows={rows} total={total} />
          ) : (
            <AnalyticsBars rows={rows.slice(0, maxBarRows)} metric={metric} />
          )}
          {!share && rows.length > maxBarRows && (
            <p className="text-muted-foreground text-xs">
              차트는 상위 {maxBarRows}개 항목을 표시합니다.
            </p>
          )}
          {report.truncated && (
            <p className="text-muted-foreground text-xs">
              항목별 수치는 GA4 상위 {rows.length}개까지 제공됩니다.
            </p>
          )}
          <details className="border-border mt-auto border-t text-[13px]">
            <summary className="group text-muted-foreground focus-visible:outline-ring flex min-h-11 cursor-pointer items-center justify-between gap-2 outline-offset-2 focus-visible:outline-2">
              항목별 수치 보기
              <ChevronDown aria-hidden="true" className="size-4 group-open:rotate-180" />
            </summary>
            {share && (
              <p className="text-muted-foreground mb-2 break-keep">
                원은 표시된 항목의 구성입니다. 각 비율은 기간 전체 활성 사용자{" "}
                {analyticsNumber.format(total)}명 기준이며 한 사람이 여러 항목에 포함될 수 있습니다.
              </p>
            )}
            <ol className="divide-border divide-y">
              {rows.map(({ id, label, count }) => (
                <li key={id} className="flex flex-wrap justify-between gap-x-3 py-2 wrap-anywhere">
                  <span className="min-w-0 flex-1 basis-1/3">{label}</span>
                  <span className="ms-auto text-right">
                    {share
                      ? `${percentage(count, total)} · ${analyticsNumber.format(count)}명`
                      : analyticsNumber.format(count)}
                  </span>
                </li>
              ))}
            </ol>
          </details>
        </>
      )}
      <AnalyticsStatus title={title} query={query} />
    </div>
  );
}
