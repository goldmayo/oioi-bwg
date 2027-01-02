import { createHttpTestServer } from "@oioi-bwg/config/vitest/http";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { afterEach, expect, it, vi } from "vitest";

import { createQueryClientFixture } from "../../../../../tests/query-client";
import { defaultDashboardLayout } from "../_model/dashboard-layout";

import { DashboardAnalytics } from "./dashboard-analytics";

const server = createHttpTestServer(window.location.href);
const createClient = createQueryClientFixture();
const key = "console:dashboard-layout:v3:dashboard-a";
const params = "?from=2025-11-01&to=2025-11-28";
vi.mock("next/navigation", () => ({ usePathname: () => "/admin" }));
vi.mock("@/shared/model/useMediaQuery", () => ({ useMediaQuery: () => false }));
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.removeItem(key);
});

function show(editing = false, search = params) {
  const { wrapper } = createClient();
  const requests: string[] = [];
  const problems = new Map<string, number>();
  server.use(
    http.get("*/api/admin/analytics", ({ request }) => {
      const input = Object.fromEntries(new URL(request.url).searchParams);
      requests.push(input.report);
      const status = problems.get(input.report);
      if (status)
        return HttpResponse.json(
          {
            code: status === 403 ? "FORBIDDEN" : "ANALYTICS_UNAVAILABLE",
            message: "통계 조회 실패",
          },
          { status },
        );
      return HttpResponse.json({
        ...input,
        timeZone: "Asia/Seoul",
        fetchedAt: "2025-12-01T00:00:00.000Z",
        sampled: false,
        truncated: false,
        thresholded: false,
        rows: [],
        totals: { users: 121, sessions: 153, views: input.report === "summary" ? 304 : 486 },
      });
    }),
  );
  render(
    <NuqsTestingAdapter searchParams={search}>
      <DashboardAnalytics editing={editing} accountId="dashboard-a" content="현황" jobs="알림" />
    </NuqsTestingAdapter>,
    { wrapper },
  );
  return { requests, problems };
}

it("갱신 실패 위젯만 마지막 값을 표시하고 거절된 보고서를 재조회에서 뺀다", async () => {
  const { requests, problems } = show(false, params + "&other=ignore");
  const refresh = screen.getByRole("button", { name: "통계 새로고침" });
  await waitFor(() => expect(refresh).toHaveProperty("disabled", false));
  expect(screen.getByRole("link", { name: "위젯 설정" }).getAttribute("href")).toBe(
    "/admin/dashboard/settings" + params,
  );
  expect(requests).toHaveLength(6);
  await screen.findByText("486");
  problems.set("summary", 503);
  problems.set("pages", 403);
  fireEvent.click(refresh);
  await screen.findByText("이 보고서를 조회할 권한이 없습니다.");
  await screen.findByText(/마지막 성공 결과/);
  expect(screen.queryByText("486")).toBeNull();
  expect(screen.getByText("121")).not.toBeNull();
  expect(screen.queryByRole("button", { name: "페이지별 조회수 다시 시도" })).toBeNull();
  problems.clear();
  fireEvent.click(screen.getByRole("button", { name: "방문 요약 다시 시도" }));
  await waitFor(() => expect(screen.queryByText(/마지막 성공 결과/)).toBeNull());
  expect(requests.slice(12)).toEqual(["summary"]);
  fireEvent.click(refresh);
  await waitFor(() => expect(requests).toHaveLength(18));
  expect(requests.slice(13).sort()).toEqual(["browsers", "devices", "sources", "summary", "trend"]);
});

it("설정 저장에 실패한 뒤 이탈을 취소하면 초안을 유지하고 저장을 다시 시도할 수 있다", async () => {
  show(true);
  const back = screen.getByRole("link", { name: "대시보드로 돌아가기" });
  expect(back.getAttribute("href")).toBe("/admin" + params);
  const toggle = screen.getByRole("checkbox", { name: "방문 요약" });
  fireEvent.click(toggle);
  vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
    throw new Error("storage");
  });
  const save = screen.getByRole("button", { name: "배치 저장" });
  fireEvent.click(save);
  await screen.findByText(/배치를 저장하지 못했습니다/);
  fireEvent.click(back);
  const dialog = await screen.findByRole("alertdialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "계속 편집" }));
  expect(toggle.getAttribute("aria-checked")).toBe("false");
  expect(localStorage.getItem(key)).toBeNull();
  fireEvent.click(save);
  await screen.findByText("배치를 저장했습니다.");
  expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({ hidden: ["summary"] });
  fireEvent.click(screen.getByRole("button", { name: "기본 배치" }));
  fireEvent.click(screen.getByRole("button", { name: "기본 배치 적용" }));
  expect(toggle.getAttribute("aria-checked")).toBe("true");
  expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({ hidden: ["summary"] });
});

it("허용되지 않는 집계 기간을 설정 링크에 전달하지 않는다", () => {
  show(false, "?from=2025-11-01&to=2999-12-31");
  expect(screen.getByRole("link", { name: "위젯 설정" }).getAttribute("href")).toBe(
    "/admin/dashboard/settings",
  );
});

it("통계를 모두 숨기면 저장한 운영 위젯 순서만 표시하고 보고서를 요청하지 않는다", () => {
  localStorage.setItem(
    key,
    JSON.stringify({
      ...defaultDashboardLayout,
      mobile: [...defaultDashboardLayout.mobile].reverse(),
      hidden: ["summary", "trend", "traffic", "pages", "devices", "browsers"],
    }),
  );
  const { requests } = show();
  expect(
    screen.getAllByRole("region").map((region) => region.getAttribute("aria-labelledby")),
  ).toEqual(["dashboard-widget-jobs", "dashboard-widget-content"]);
  expect(screen.queryByRole("button", { name: /통계 기간 변경/ })).toBeNull();
  expect(screen.queryByRole("button", { name: "통계 새로고침" })).toBeNull();
  expect(requests).toEqual([]);
});

it("추세가 숨겨지면 요약을 위해 별도로 일별 데이터를 조회하지 않는다", async () => {
  localStorage.setItem(key, JSON.stringify({ ...defaultDashboardLayout, hidden: ["trend"] }));
  const { requests } = show();
  await screen.findByText("121");
  await waitFor(() => expect(requests).toHaveLength(5));
  expect(requests).not.toContain("trend");
  expect(screen.queryByRole("group", { name: "추세 지표" })).toBeNull();
  expect(screen.getByRole("region", { name: "방문 요약" }).querySelector("svg")).toBeNull();
});
