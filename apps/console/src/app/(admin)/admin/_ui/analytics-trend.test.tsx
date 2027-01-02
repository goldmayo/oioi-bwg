import type { AnalyticsReport } from "@oioi-bwg/contracts/analytics";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import {
  AnalyticsMetricPicker,
  AnalyticsSummary,
  AnalyticsTrend,
  TrendCursorProvider,
} from "./analytics-trend";

const trend: AnalyticsReport = {
  from: "2025-11-01",
  to: "2025-11-03",
  report: "trend",
  timeZone: "Asia/Seoul",
  fetchedAt: "2025-12-01T00:00:00.000Z",
  sampled: false,
  truncated: false,
  thresholded: false,
  totals: { users: 123, sessions: 230, views: 780 },
  rows: [
    { label: "20251101", users: 123, sessions: 230, views: 780 },
    { label: "20251103", users: 0, sessions: 0, views: 0 },
  ],
};

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
});

it("요약은 기간 집계만 표시하고 해당 기간의 사용 가능한 추세만 곁들인다", () => {
  const summary: AnalyticsReport = {
    ...trend,
    report: "summary",
    rows: [],
    totals: { users: 120, sessions: 230, views: 1234567890 },
  };
  const { container, rerender } = render(<AnalyticsSummary report={summary} trend={trend} />);
  expect(screen.getByText("120")).toBeTruthy();
  expect(screen.getByText("1,234,567,890")).toBeTruthy();
  expect(container.querySelectorAll("svg")).toHaveLength(3);
  rerender(<AnalyticsSummary report={summary} trend={{ ...trend, from: "2025-10-28" }} />);
  expect(container.querySelector("svg")).toBeNull();
  rerender(<AnalyticsSummary report={summary} />);
  expect(container.querySelector("svg")).toBeNull();
  rerender(<AnalyticsSummary trend={trend} />);
  expect(container.querySelector("svg")).toBeNull();
  expect(screen.getAllByText("—")).toHaveLength(3);
});

it("일별 표에서 집계 누락과 실제 0, 지표의 단위를 구분한다", () => {
  const change = vi.fn();
  render(
    <TrendCursorProvider>
      <AnalyticsMetricPicker metric="users" onChange={change} />
      <AnalyticsTrend metric="users" report={trend} onCurveReady={vi.fn()} />
    </TrendCursorProvider>,
  );
  expect(screen.getByText("0명")).toBeTruthy();
  fireEvent.click(screen.getByText("일별 수치 보기"));
  const table = within(screen.getByRole("table"));
  expect(table.getByText("활성 사용자 (명)")).toBeTruthy();
  expect(table.getByText("—").closest("tr")?.textContent).toContain("2025-11-02");
  expect(table.getByText("0").closest("tr")?.textContent).toContain("2025-11-03");
  fireEvent.click(screen.getByRole("button", { name: "페이지 조회수" }));
  expect(change).toHaveBeenCalledWith("views");
});

it("하루짜리 집계의 수치를 표시하고 빈 기간에는 추세를 그리지 않는다", () => {
  const singleDay = { ...trend, to: trend.from, rows: trend.rows.slice(0, 1) };
  const { rerender } = render(
    <AnalyticsTrend report={singleDay} metric="sessions" onCurveReady={vi.fn()} />,
  );
  expect(screen.getByText("230회")).toBeTruthy();
  rerender(
    <AnalyticsTrend report={{ ...singleDay, rows: [] }} metric="sessions" onCurveReady={vi.fn()} />,
  );
  expect(screen.getByText("선택한 기간에 표시할 데이터가 없습니다.")).toBeTruthy();
  expect(screen.queryByRole("figure")).toBeNull();
});
