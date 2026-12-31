import { createHttpTestServer } from "@oioi-bwg/config/vitest/http";
import type { Notification } from "@oioi-bwg/contracts/notification";
import type { QueryClient } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http as handlers, HttpResponse } from "msw";
import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { beforeEach as beforeHttp } from "vitest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { notificationQueries } from "@/entities/notification";

import { http } from "@/shared/api/http-client";
import {
  NavigationConfirmationProvider,
  useNavigationBlocker,
} from "@/shared/model/navigation-confirmation";

import { createQueryClientFixture } from "../../../../../../tests/query-client";

import { NotificationHistory } from "./NotificationHistory";

const server = createHttpTestServer(window.location.href);
const createClient = createQueryClientFixture();
let queryFixture: ReturnType<typeof createClient>;
beforeHttp(() => {
  vi.spyOn(http, "get");
  vi.spyOn(http, "patch");
  vi.spyOn(http, "postVoid");
});

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  enable: vi.fn(),
  disable: vi.fn(),
  wide: true,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, replace: mocks.replace }),
  usePathname: () => "/admin/notifications",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/shared/model/useMediaQuery", () => ({ useMediaQuery: () => mocks.wide }));
vi.mock("../../../_ui/notification-provider", () => ({
  useNotificationContext: () => ({
    accountId,
    pushState: "enabled",
    enable: mocks.enable,
    disable: mocks.disable,
  }),
}));

const accountId = "019a0170-0000-7000-8000-000000000001";
let client: QueryClient;
let items: Notification[];
const requests = () =>
  vi
    .mocked(http.get)
    .mock.calls.filter(([url]) => url.includes("/history?"))
    .map(([url]) => new URL(url, "http://local").searchParams);
beforeEach(() => {
  mocks.wide = true;
  queryFixture = createClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  client = queryFixture.client;
  items = Array.from({ length: 25 }, (_, index) => ({
    id: `019a0170-0000-7000-8000-${String(index + 2).padStart(12, "0")}`,
    resourceId: accountId,
    resourceType: "WAVEFORM_JOB",
    type: index % 2 ? "WAVEFORM_FAILED" : "WAVEFORM_SUCCEEDED",
    title: `작업 결과 ${index + 1}`,
    createdAt: "2026-11-03T00:00:00.000Z",
    readAt: index < 20 ? "2026-11-03T01:00:00.000Z" : null,
    href: `/admin/waveform-jobs/${accountId}`,
  }));
  server.use(
    handlers.get("*/api/admin/notifications/history", ({ request }) => {
      const query = new URL(request.url).searchParams;
      const filtered = items.filter(
        (item) =>
          (query.get("status") !== "unread" || !item.readAt) &&
          (!query.has("type") || item.type === query.get("type")),
      );
      const offset = Number(query.get("offset"));
      return HttpResponse.json({
        items: filtered.slice(offset, offset + Number(query.get("limit"))),
        totalCount: filtered.length,
        unreadCount: items.filter((item) => !item.readAt).length,
      });
    }),
    handlers.get("*/api/admin/notifications/:id", ({ params }) =>
      HttpResponse.json(items.find((item) => item.id === params.id)),
    ),
    handlers.patch("*/api/admin/notifications/:id/read", ({ params }) => {
      const item = items.find((item) => item.id === params.id)!;
      item.readAt = item.createdAt;
      return HttpResponse.json({ ...item });
    }),
    handlers.post("*/api/admin/notifications/read-all", () => {
      items = items.map((item) => ({ ...item, readAt: item.createdAt }));
      return new HttpResponse(null, { status: 204 });
    }),
  );
  mocks.disable.mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  client.clear();
  vi.clearAllMocks();
});
function mount(searchParams = "", selectedId?: string, blocker?: (proceed: () => void) => void) {
  function DirtyForm() {
    useNavigationBlocker(blocker ?? null);
    return null;
  }
  render(
    <queryFixture.wrapper>
      <NuqsTestingAdapter hasMemory searchParams={searchParams}>
        <NavigationConfirmationProvider>
          <DirtyForm />
          <NotificationHistory selectedId={selectedId} />
        </NavigationConfirmationProvider>
      </NuqsTestingAdapter>
    </queryFixture.wrapper>,
  );
}

it("기본 10개와 읽음 상태를 표시하고 목록 진입만으로 읽지 않으며 선택 UI를 제공하지 않는다", async () => {
  mount();
  await screen.findByText("1–10 / 25개");
  expect(screen.getByRole("columnheader", { name: /읽음 상태/ })).toBeTruthy();
  expect(screen.getAllByText("읽음")).toHaveLength(10);
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(vi.mocked(http.patch)).not.toHaveBeenCalled();
  expect(requests()[0].get("limit")).toBe("10");
  expect(vi.mocked(http.get).mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
});
it("상태 열을 늘린 뒤 모바일로 전환하면 제목과 시간을 함께 읽을 수 있다", async () => {
  mount("?result=WAVEFORM_FAILED");
  await screen.findByText("1–10 / 12개");
  const handle = screen.getByRole("separator", { name: "읽음 상태 크기 조절" });
  fireEvent.keyDown(handle, { key: "ArrowRight" });
  expect(handle.getAttribute("aria-valuenow")).toBe("122");
  mocks.wide = false;
  fireEvent.click(screen.getByRole("button", { name: "파형 생성 실패 해제" }));
  await screen.findByText("1–10 / 25개");
  expect(screen.getByRole("table").style.minWidth).toBe("276px");
  expect(screen.getByText("작업 결과 1").closest("button")?.querySelector("time")).toBeTruthy();
});
it("마지막과 첫 페이지를 서버에 요청하고 작업 결과 조건을 유지한다", async () => {
  mount("?result=WAVEFORM_FAILED");
  await screen.findByText("1–10 / 12개");
  fireEvent.click(screen.getByRole("button", { name: "마지막 페이지" }));
  await screen.findByText("11–12 / 12개");
  expect(requests().at(-1)?.get("offset")).toBe("10");
  expect(requests().at(-1)?.get("type")).toBe("WAVEFORM_FAILED");
  fireEvent.click(screen.getByRole("button", { name: "첫 페이지" }));
  await screen.findByText("1–10 / 12개");
  expect(screen.getByText("작업 결과 2")).toBeTruthy();
});
it("다음 페이지·표시 개수는 서버 페이지를 요청하며 필터 변경은 첫 페이지로 돌아간다", async () => {
  mount();
  await screen.findByText("1–10 / 25개");
  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  await screen.findByText("11–20 / 25개");
  expect(requests().at(-1)?.get("offset")).toBe("10");
  fireEvent.change(screen.getByRole("combobox", { name: "표시 개수" }), {
    target: { value: "20" },
  });
  await screen.findByText("1–20 / 25개");
  fireEvent.mouseDown(screen.getByRole("tab", { name: /안 읽은 알림/ }), {
    button: 0,
    ctrlKey: false,
  });
  await screen.findByText("1–5 / 5개");
  expect(screen.getAllByText("안 읽음")).toHaveLength(5);
  expect(requests().at(-1)?.get("status")).toBe("unread");
});
it("URL의 상태·결과 필터를 AND로 적용하고 조회 범위를 벗어난 페이지를 보정한다", async () => {
  mount("?view=unread&result=WAVEFORM_FAILED&page=4");
  await screen.findByText("1–2 / 2개");
  expect(requests().at(-1)?.get("offset")).toBe("0");
  expect(requests().at(-1)?.get("type")).toBe("WAVEFORM_FAILED");
  expect(screen.getAllByText("안 읽음")).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "파형 생성 실패 해제" }));
  await screen.findByText("1–5 / 5개");
  expect(requests().at(-1)?.has("type")).toBe(false);
  expect(requests().at(-1)?.get("status")).toBe("unread");
});
it("읽음 처리가 성공한 뒤 미저장 확인을 거쳐 이동하며 중복 클릭은 한 번만 처리한다", async () => {
  const block = vi.fn();
  mount("?view=unread", undefined, block);
  const title = await screen.findByRole("button", { name: /작업 결과 21$/ });
  title.focus();
  fireEvent.click(title.closest("tr")!.querySelector("td")!);
  fireEvent.click(title);
  await waitFor(() => expect(block).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("tabpanel")));
  expect(vi.mocked(http.patch)).toHaveBeenCalledTimes(1);
  expect(mocks.push).not.toHaveBeenCalled();
  await act(() => block.mock.calls[0][0]());
  expect(mocks.push).toHaveBeenCalledWith(items[20].href);
});
it("읽음 응답을 잃으면 재조회하고 이동하거나 자동 재제출하지 않는다", async () => {
  server.use(
    handlers.patch("*/api/admin/notifications/:id/read", () => HttpResponse.error(), {
      once: true,
    }),
  );
  mount("?view=unread");
  fireEvent.click(await screen.findByRole("button", { name: /작업 결과 21$/ }));
  await screen.findByText(/읽음 처리 결과를 확인하지 못했습니다/);
  expect(requests()).toHaveLength(2);
  expect(http.patch).toHaveBeenCalledOnce();
  expect(mocks.push).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /작업 결과 21$/ }));
  await waitFor(() => expect(mocks.push).toHaveBeenCalledOnce());
});
it("읽음 뒤 안 읽은 알림 마지막 행이 사라져도 이동 취소 시 목록과 초점을 유지한다", async () => {
  items.forEach((item, index) => {
    if (index !== 24) item.readAt = item.createdAt;
  });
  const cancel = vi.fn();
  mount("?view=unread", undefined, cancel);
  const row = await screen.findByRole("button", { name: /작업 결과 25$/ });
  row.focus();
  fireEvent.click(row);
  await screen.findByText("조건에 맞는 알림이 없습니다.");
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("tabpanel")));
  expect(cancel).toHaveBeenCalledOnce();
  expect(items[24].readAt).toBeTruthy();
  expect(mocks.push).not.toHaveBeenCalled();
});

it("모두 읽음은 결과 조건 없이도 범위를 알리고 첫 페이지로 돌아간다", async () => {
  mount("?page=2");
  await screen.findByText("11–20 / 25개");
  expect(screen.getByText(/계정 전체 안 읽은 알림 5개 · 필터 밖과 다른 페이지 포함/)).toBeTruthy();
  const button = screen.getByRole("button", { name: "모두 읽음" });
  fireEvent.click(button);
  fireEvent.click(button);
  await screen.findByText("1–10 / 25개");
  expect(http.postVoid).toHaveBeenCalledOnce();
  expect(requests().at(-1)?.get("offset")).toBe("0");
});

it("모두 읽음은 필터 밖까지 처리하고 계정의 벨·내역 캐시를 함께 갱신한다", async () => {
  const bell = notificationQueries.list(accountId).queryKey;
  const other = notificationQueries.list("other-account").queryKey;
  client.setQueryData(bell, { pages: [], pageParams: [] });
  client.setQueryData(other, { pages: [], pageParams: [] });
  mount("?view=unread&result=WAVEFORM_FAILED");
  await screen.findByText("1–2 / 2개");
  expect(screen.getByText(/계정 전체 안 읽은 알림 5개/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "모두 읽음" }));
  await screen.findByText("조건에 맞는 알림이 없습니다.");
  expect(vi.mocked(http.postVoid)).toHaveBeenCalledWith("/api/admin/notifications/read-all");
  expect(items.every((item) => item.readAt)).toBe(true);
  expect(client.getQueryState(bell)?.isInvalidated).toBe(true);
  expect(client.getQueryState(other)?.isInvalidated).toBe(false);
});
it("조회 실패에서 재시도하고 단건 알림 진입은 읽은 뒤 결과로 대체 이동한다", async () => {
  server.use(
    handlers.get("*/api/admin/notifications/history", () => HttpResponse.error(), { once: true }),
  );
  mount();
  await screen.findByText("알림을 불러오지 못했습니다.");
  fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
  await screen.findByText("1–10 / 25개");
  cleanup();
  history.replaceState(null, "", "/admin/notifications?notificationId=" + items[24].id);
  mount("", items[24].id);
  await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith(items[24].href));
  history.replaceState(null, "", "/");
  expect(vi.mocked(http.patch)).toHaveBeenCalledTimes(1);
});
it("재조회 실패 시 기존 결과를 구분하고 권한이 거절되면 내역과 동작을 숨긴다", async () => {
  mount();
  await screen.findByText("1–10 / 25개");
  server.use(
    handlers.get("*/api/admin/notifications/history", () => HttpResponse.error(), { once: true }),
    handlers.get("*/api/admin/notifications/history", () =>
      HttpResponse.json({ code: "FORBIDDEN", message: "거절" }, { status: 403 }),
    ),
  );
  fireEvent.click(screen.getByRole("button", { name: "다시 조회" }));
  await screen.findByText(/이전 결과를 표시합니다/);
  expect(screen.getByText("작업 결과 1")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
  await screen.findByText("알림 내역을 볼 권한이 없습니다.");
  expect(screen.getByRole("link", { name: "콘솔 첫 화면으로" }).getAttribute("href")).toBe("/");
  expect(screen.queryByRole("table")).toBeNull();
  expect(screen.queryByRole("button", { name: "모두 읽음" })).toBeNull();
});
it("브라우저 알림은 사용자 조작으로만 변경하며 실패를 알린다", async () => {
  mocks.disable.mockRejectedValueOnce(new Error("offline"));
  mount();
  await screen.findByText("1–10 / 25개");
  expect(mocks.disable).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("switch", { name: "브라우저 알림" }));
  await screen.findByText(/브라우저 알림 설정을 변경하지 못했습니다/);
  expect(mocks.disable).toHaveBeenCalledOnce();
});

it("모바일에서는 알림 설정 시트를 열어 텍스트 없이 스위치 상태를 제공한다", async () => {
  mocks.wide = false;
  mount();
  await screen.findByText("1–10 / 25개");
  expect(screen.queryByRole("switch")).toBeNull();
  expect(screen.getAllByRole("button", { name: "모두 읽음" })).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "알림 설정" }));
  expect(screen.getByRole("dialog", { name: "알림 설정" })).toBeTruthy();
  const toggle = screen.getByRole("switch", { name: "브라우저 알림" });
  expect(toggle.getAttribute("aria-checked")).toBe("true");
  expect(screen.queryByText("ON", { exact: true })).toBeNull();
  fireEvent.click(toggle);
  await waitFor(() => expect(mocks.disable).toHaveBeenCalledOnce());
  fireEvent.click(screen.getByRole("button", { name: "알림 설정 닫기" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});
