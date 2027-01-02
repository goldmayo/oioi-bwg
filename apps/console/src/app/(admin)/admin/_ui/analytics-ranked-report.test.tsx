import type { AnalyticsReport } from "@oioi-bwg/contracts/analytics";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import type { AnalyticsResult } from "../_model/use-dashboard-analytics";

import { AnalyticsRankedReport } from "./analytics-ranked-report";

function result(
  counts: [string, number][],
  total: number,
  overrides: Partial<AnalyticsReport> = {},
): AnalyticsResult {
  return {
    isPending: false,
    isFetching: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
    data: {
      report: "devices",
      from: "2026-01-01",
      to: "2026-01-07",
      fetchedAt: "2026-01-08T00:00:00.000Z",
      timeZone: "Asia/Seoul",
      thresholded: false,
      sampled: false,
      truncated: false,
      totals: { users: total, views: total, sessions: total },
      rows: counts.map(([label, count]) => ({
        label,
        users: count,
        sessions: count,
        views: count,
      })),
      ...overrides,
    },
  };
}

it("긴 제목과 수치를 보존하며 막대 8개와 GA4 상위 20개를 구분한다", () => {
  const label = "내 이름 맑음 응원법과 아주 긴 제목을 가진 또 다른 공개 페이지";
  const query = result(
    Array.from({ length: 20 }, (_, i) => [`${label} ${i + 1}`, 1500 - i]),
    30_000,
    { report: "pages", truncated: true },
  );
  render(<AnalyticsRankedReport title="페이지별 조회수" metric="views" query={query} />);
  const list = screen.getByRole("list", { name: "상위 항목" });
  expect(within(list).getAllByRole("listitem")).toHaveLength(8);
  expect(within(list).getByText(`${label} 1`)).not.toBeNull();
  expect(within(list).getByText("1,500")).not.toBeNull();
  expect(screen.getByText(/상위 8개/)).not.toBeNull();
  expect(screen.getByText(/상위 20개/)).not.toBeNull();
  fireEvent.click(screen.getByText("항목별 수치 보기"));
  expect(screen.getByText(`${label} 20`)).not.toBeNull();
  expect(screen.getByText("1,481")).not.toBeNull();
});

it("도넛의 구성 합계와 기간 대비 중복 사용자 비율을 구분하며 범례를 선택한다", () => {
  const query = result(
    [
      ["mobile", 80],
      ["desktop", 40],
      ["tablet", 0],
    ],
    100,
  );
  render(<AnalyticsRankedReport title="기기별 활성 사용자" query={query} metric="users" share />);
  const mobile = screen.getByRole("button", { name: /모바일 80명 80%/ });
  const desktop = screen.getByRole("button", { name: /데스크톱 40명 40%/ });
  expect(mobile.getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(desktop);
  expect(desktop.getAttribute("aria-pressed")).toBe("true");
  expect(mobile.getAttribute("aria-pressed")).toBe("false");
  expect(screen.getAllByText("40%")).toHaveLength(2);
  expect(screen.getAllByRole("button")).toHaveLength(2);
  fireEvent.click(screen.getByText("항목별 수치 보기"));
  expect(screen.getByText(/한 사람이 여러 항목/)).not.toBeNull();
  expect(screen.getByText("0% · 0명")).not.toBeNull();
});

it("양수 항목 여섯 개부터 상위 네 개 외 나머지를 합산하되 상세에 각각 표시한다", () => {
  const query = result(
    [
      ["A", 30],
      ["B", 20],
      ["C", 17],
      ["D", 15],
      ["E", 12],
      ["F", 6],
    ],
    100,
    { report: "browsers" },
  );
  render(
    <AnalyticsRankedReport title="브라우저별 활성 사용자" query={query} metric="users" share />,
  );
  expect(screen.getAllByRole("button")).toHaveLength(5);
  expect(screen.getByRole("button", { name: /그 외 2개 항목 18명 합계/ })).not.toBeNull();
  fireEvent.click(screen.getByText("항목별 수치 보기"));
  expect(screen.getByText("12% · 12명")).not.toBeNull();
  expect(screen.getByText("6% · 6명")).not.toBeNull();
});

it("분모가 0이면 비율은 대시로 남기고 실제 0명을 빈 결과와 구별한다", () => {
  const { rerender } = render(
    <AnalyticsRankedReport
      title="기기별 활성 사용자"
      query={result([["mobile", 0]], 0)}
      metric="users"
      share
    />,
  );
  expect(screen.queryByRole("figure")).toBeNull();
  fireEvent.click(screen.getByText("항목별 수치 보기"));
  expect(screen.getByText("— · 0명")).not.toBeNull();
  rerender(
    <AnalyticsRankedReport title="기기별 활성 사용자" query={result([], 0)} metric="users" share />,
  );
  expect(screen.getByText(/표시할 데이터가 없습니다/)).not.toBeNull();
  expect(screen.queryByText("— · 0명")).toBeNull();
});
