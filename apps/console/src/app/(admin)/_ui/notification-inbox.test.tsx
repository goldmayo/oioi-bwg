import { createHttpTestServer } from "@oioi-bwg/config/vitest/http";
import type { QueryClient } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http as handlers, HttpResponse } from "msw";
import { beforeEach as beforeHttp } from "vitest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { http } from "@/shared/api/http-client";
import {
  NavigationConfirmationProvider,
  useNavigationBlocker,
} from "@/shared/model/navigation-confirmation";

import { createQueryClientFixture } from "../../../../tests/query-client";

import { NotificationBell } from "./notification-bell";
import { NotificationInbox } from "./notification-inbox";
import { NotificationProvider } from "./notification-provider";

const server = createHttpTestServer(window.location.href);
vi.mock("@/features/auth", () => ({ useSessionReview: () => ({ status: "ready" }) }));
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
}));
vi.mock("next/navigation", () => ({
  usePathname: () => location.pathname,
  useRouter: () => ({ push: mocks.push, replace: mocks.replace }),
}));
const accountId = "019a0170-0000-7000-8000-000000000001";
const item = {
  id: "019a0170-0000-7000-8000-000000000002",
  type: "WAVEFORM_SUCCEEDED",
  resourceType: "WAVEFORM_JOB",
  resourceId: accountId,
  createdAt: "2026-10-27T00:00:00.000Z",
  readAt: null,
  title: "고민중독 · 파형 생성을 완료했습니다.",
  href: `/admin/waveform-jobs/${accountId}`,
};
let client: QueryClient;
beforeEach(() => {
  queryFixture = createClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  client = queryFixture.client;
  server.use(
    handlers.get("*/api/admin/notifications", () =>
      HttpResponse.json({ items: [item], nextCursor: null, unreadCount: 1 }),
    ),
    handlers.get("*/api/admin/notifications/:id", () => HttpResponse.json(item)),
    handlers.patch("*/api/admin/notifications/:id/read", () =>
      HttpResponse.json({ ...item, readAt: item.createdAt }),
    ),
    handlers.post(
      "*/api/admin/notifications/read-all",
      () => new HttpResponse(null, { status: 204 }),
    ),
  );
});
afterEach(() => {
  history.replaceState(null, "", "/");
  cleanup();
  client.clear();
  vi.clearAllMocks();
});
function mount(selectedId?: string) {
  render(
    <queryFixture.wrapper>
      <NotificationProvider accountId={accountId} config={null}>
        <NotificationInbox selectedId={selectedId} />
      </NotificationProvider>
    </queryFixture.wrapper>,
  );
}
function mountBell(blocker: ((proceed: () => void) => void) | null = null) {
  function DirtyForm() {
    useNavigationBlocker(blocker);
    return null;
  }
  render(
    <queryFixture.wrapper>
      <NavigationConfirmationProvider>
        <DirtyForm />
        <NotificationProvider accountId={accountId} config={null}>
          <NotificationBell />
        </NotificationProvider>
      </NavigationConfirmationProvider>
    </queryFixture.wrapper>,
  );
}
it("시트에서 곡명과 한국 시각을 표시하며 이탈 승인 후에만 읽음 없이 전체 내역으로 이동한다", async () => {
  const block = vi.fn();
  mountBell(block);
  fireEvent.click(await screen.findByRole("button", { name: "알림, 읽지 않은 알림 1개" }));
  await screen.findByRole("button", { name: /고민중독.*2026\.10\.27 09:00.*읽지 않음/ });
  fireEvent.click(screen.getByRole("button", { name: "전체 내역" }));
  expect(block).toHaveBeenCalledOnce();
  expect(mocks.push).not.toHaveBeenCalled();
  expect(screen.getByRole("dialog", { name: "알림" })).toBeTruthy();
  await act(() => block.mock.calls[0][0]());
  expect(mocks.push).toHaveBeenCalledWith("/admin/notifications");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(http.patch).not.toHaveBeenCalled();
  expect(http.postVoid).not.toHaveBeenCalled();
});
it("현재 보고 있는 내역 화면으로 다시 이동해 필터를 지우지 않는다", async () => {
  history.replaceState(null, "", "/admin/notifications?view=unread");
  mountBell();
  fireEvent.click(await screen.findByRole("button", { name: "알림, 읽지 않은 알림 1개" }));
  expect(screen.queryByRole("button", { name: "전체 내역" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "알림 닫기" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(mocks.push).not.toHaveBeenCalled();
  expect(location.search).toBe("?view=unread");
});
it("푸시를 사용할 수 없어도 내역을 표시하며 열기만 해서는 읽지 않는다", async () => {
  mount();
  await screen.findByRole("button", { name: /파형 생성을 완료했습니다/ });
  expect(screen.getByText(/결과는 알림함에서/)).toBeTruthy();
  expect(vi.mocked(http.patch)).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /파형 생성을 완료했습니다/ }));
  await waitFor(() => expect(mocks.push).toHaveBeenCalledWith(item.href));
  expect(vi.mocked(http.patch)).toHaveBeenCalledWith(`/api/admin/notifications/${item.id}/read`);
});
it("모두 읽음의 204 응답을 수용하고 내역을 갱신한다", async () => {
  mount();
  await screen.findByRole("button", { name: /파형 생성을 완료했습니다/ });
  expect(screen.getByText(/이 계정 전체에 적용됩니다/)).toBeTruthy();
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "모두 읽음" }));
  });
  await waitFor(() =>
    expect(vi.mocked(http.postVoid)).toHaveBeenCalledWith("/api/admin/notifications/read-all"),
  );
  await waitFor(() =>
    expect(
      vi.mocked(http.get).mock.calls.filter(([url]) => url.includes("?")).length,
    ).toBeGreaterThan(1),
  );
});
it("모두 읽음 직후의 갱신 실패만 처리 성공으로 안내하고 재조회 뒤에는 해제한다", async () => {
  mount();
  await screen.findByText(item.title);
  const failOnce = () =>
    server.use(
      handlers.get("*/api/admin/notifications", () => HttpResponse.error(), { once: true }),
    );
  failOnce();
  fireEvent.click(screen.getByRole("button", { name: "모두 읽음" }));
  await screen.findByText(/모두 읽음은 적용됐지만/);
  fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  failOnce();
  await act(async () => {
    await client.invalidateQueries();
  });
  await screen.findByText(/이전 결과를 표시합니다/);
  expect(http.postVoid).toHaveBeenCalledOnce();
});
it("OS 알림의 읽음 결과가 불확실하면 내역만 재조회하고 자동 재시도나 이동을 막는다", async () => {
  server.use(handlers.patch("*/api/admin/notifications/:id/read", () => HttpResponse.error()));
  history.replaceState(
    null,
    "",
    "/admin/notifications?view=unread&notificationId=" + item.id + "#history",
  );
  mount(item.id);
  await screen.findByText(/읽음 처리 결과를 확인하지 못했습니다/);
  expect(http.patch).toHaveBeenCalledOnce();
  expect(vi.mocked(http.get).mock.calls.filter(([url]) => url.includes("?"))).toHaveLength(2);
  expect(mocks.replace).not.toHaveBeenCalled();
  expect(location.search + location.hash).toBe("?view=unread#history");
  cleanup();
  mount(item.id);
  await screen.findByRole("button", { name: /파형 생성을 완료했습니다/ });
  await waitFor(() => expect(client.isFetching()).toBe(0));
  expect(http.patch).toHaveBeenCalledOnce();
});
it("일괄 처리 응답 유실 시 조회만 갱신하고 다른 읽음 요청과 겹치지 않는다", async () => {
  server.use(handlers.post("*/api/admin/notifications/read-all", () => HttpResponse.error()));
  mount();
  const row = await screen.findByRole("button", { name: /파형 생성을 완료했습니다/ });
  fireEvent.click(screen.getByRole("button", { name: "모두 읽음" }));
  fireEvent.click(row);
  await screen.findByText(/읽음 처리 결과를 확인하지 못했습니다/);
  expect(http.patch).not.toHaveBeenCalled();
  expect(http.postVoid).toHaveBeenCalledOnce();
  expect(http.get).toHaveBeenCalledTimes(2);
});
it("이전 페이지 조회만 실패하면 표시 중인 알림을 유지하고 나머지만 다시 불러온다", async () => {
  const later = { ...item, id: accountId, title: "이전 알림 내용" };
  server.use(
    handlers.get(
      "*/api/admin/notifications",
      () => HttpResponse.json({ items: [item], nextCursor: item.id, unreadCount: 2 }),
      { once: true },
    ),
    handlers.get("*/api/admin/notifications", () => HttpResponse.error(), { once: true }),
    handlers.get("*/api/admin/notifications", () =>
      HttpResponse.json({ items: [later], nextCursor: null, unreadCount: 2 }),
    ),
  );
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "이전 알림 더 보기" }));
  await screen.findByText("이전 알림을 불러오지 못했습니다.");
  expect(screen.getByText(item.title)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "이전 알림 다시 불러오기" }));
  await screen.findByText(later.title);
  expect(http.get).toHaveBeenCalledTimes(3);
  expect(http.patch).not.toHaveBeenCalled();
});
it("권한 거절 후에는 이전 내역과 건수, 재시도를 숨긴다", async () => {
  server.use(
    handlers.get("*/api/admin/notifications", () =>
      HttpResponse.json({ code: "FORBIDDEN", message: "거절" }, { status: 403 }),
    ),
  );
  mount();
  await screen.findByText("알림 내역을 볼 권한이 없습니다.");
  expect(screen.queryByText(/읽지 않은 알림/)).toBeNull();
  expect(screen.queryByRole("button", { name: "다시 시도" })).toBeNull();
});
it("OS 알림 선택은 검증된 단건을 읽은 뒤 결과로 이동한다", async () => {
  history.replaceState(null, "", "/admin/notifications?notificationId=" + item.id);
  mount(item.id);
  await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith(item.href));
  expect(vi.mocked(http.patch)).toHaveBeenCalledTimes(1);
});
it("다른 계정의 조회 캐시를 함께 사용하지 않는다", async () => {
  const { notificationQueryKeys } = await import("@/entities/notification");
  expect(notificationQueryKeys.all(accountId)).not.toEqual(
    notificationQueryKeys.all("other-account"),
  );
});

it("알림을 읽은 뒤에도 미저장 폼의 승인이 있어야 결과로 이동한다", async () => {
  const block = vi.fn();
  function DirtyForm() {
    useNavigationBlocker(block);
    return null;
  }
  render(
    <queryFixture.wrapper>
      <NavigationConfirmationProvider>
        <DirtyForm />
        <NotificationProvider accountId={accountId} config={null}>
          <NotificationInbox />
        </NotificationProvider>
      </NavigationConfirmationProvider>
    </queryFixture.wrapper>,
  );
  fireEvent.click(await screen.findByRole("button", { name: /파형 생성을 완료했습니다/ }));
  await waitFor(() => expect(block).toHaveBeenCalledTimes(1));
  expect(vi.mocked(http.patch)).toHaveBeenCalledTimes(1);
  expect(mocks.push).not.toHaveBeenCalled();
  await act(() => block.mock.calls[0][0]());
  expect(mocks.push).toHaveBeenCalledWith(item.href);
});
