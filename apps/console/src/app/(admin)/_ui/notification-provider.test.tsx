import { createHttpTestServer } from "@oioi-bwg/config/vitest/http";
import type { QueryClient } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http as handlers, HttpResponse } from "msw";
import { beforeEach as beforeHttp } from "vitest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { http } from "@/shared/api/http-client";

import { createQueryClientFixture } from "../../../../tests/query-client";

import { InboxPushControl } from "./inbox-push-control";
import { NotificationBell } from "./notification-bell";
import { NotificationProvider, useNotificationContext } from "./notification-provider";

const server = createHttpTestServer(window.location.href);
const createClient = createQueryClientFixture();
let queryFixture: ReturnType<typeof createClient>;
beforeHttp(() => {
  vi.spyOn(http, "put");
  vi.spyOn(http, "delete");
});
const mocks = vi.hoisted(() => ({
  status: "ready",
  connect: vi.fn(),
  disconnect: vi.fn(),
  router: { push: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() },
}));
vi.mock("../_lib/push-client", () => ({
  connectPush: mocks.connect,
  disconnectPush: mocks.disconnect,
}));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("next/navigation", () => ({ useRouter: () => mocks.router, usePathname: () => "/" }));
vi.mock("@/features/auth", () => ({ useSessionReview: () => ({ status: mocks.status }) }));
const id = "019a0170-0000-7000-8000-000000000001";
const config = {
  apiKey: "public",
  projectId: "demo-push",
  appId: "demo-app",
  messagingSenderId: "123",
  vapidKey: "a".repeat(87),
};
let client: QueryClient;
const original = Object.getOwnPropertyDescriptor(navigator, "serviceWorker");
beforeEach(() => {
  mocks.status = "ready";
  localStorage.clear();
  queryFixture = createClient({ defaultOptions: { mutations: { retry: false } } });
  client = queryFixture.client;
  vi.stubGlobal("Notification", { permission: "granted" });
  vi.stubGlobal("PushManager", class {});
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: {} });
  server.use(handlers.put("*/api/admin/push-installations", () => HttpResponse.json({ id })));
  mocks.disconnect.mockResolvedValue(undefined);
  mocks.connect.mockImplementation(async (_config, handlers) => {
    await handlers.onRegistered("local-fid-1234567890123");
    return () => {};
  });
});
afterEach(() => {
  cleanup();
  client.clear();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  if (original) Object.defineProperty(navigator, "serviceWorker", original);
  else Reflect.deleteProperty(navigator, "serviceWorker");
});
function Probe() {
  const value = useNotificationContext();
  return (
    <>
      <output>{value.pushState}</output>
      <button
        onClick={() => {
          void value.disable().catch(() => {});
        }}
      >
        끄기
      </button>
    </>
  );
}
it("등록 식별자를 보관하지 않고 해제 실패 시 재연결에 한 번만 재시도한다", async () => {
  server.use(
    handlers.delete("*/api/admin/push-installations", () => HttpResponse.error(), {
      once: true,
    }),
    handlers.delete(
      "*/api/admin/push-installations",
      () => new HttpResponse(null, { status: 204 }),
    ),
  );
  render(
    <queryFixture.wrapper>
      <NotificationProvider accountId={id} config={config}>
        <Probe />
      </NotificationProvider>
    </queryFixture.wrapper>,
  );
  await screen.findByText("enabled");
  expect(localStorage.getItem("oioi:push-installation:v1")).toBeNull();
  expect(localStorage.getItem("oioi:push-registered:v1")).toBe("true");
  await waitFor(() => expect(client.getMutationCache().getAll()).toHaveLength(0));
  fireEvent.click(screen.getByRole("button", { name: "끄기" }));
  await waitFor(() => expect(mocks.disconnect).toHaveBeenCalledOnce());
  await screen.findByText("removalUnknown");
  expect(localStorage.getItem("oioi:push-disabled:v1")).toBe("true");
  expect(localStorage.getItem("oioi:push-registered:v1")).toBe("true");
  fireEvent(window, new Event("online"));
  fireEvent(window, new Event("focus"));
  await waitFor(() => expect(localStorage.getItem("oioi:push-registered:v1")).toBeNull());
  expect(localStorage.getItem("oioi:push-disabled:v1")).toBe("true");
  await screen.findByText("disabled");
  expect(vi.mocked(http.delete)).toHaveBeenCalledTimes(2);
  expect(mocks.connect).toHaveBeenCalledTimes(1);
});

it("기존 설치 ID는 푸시 설정이 없는 기기에서도 정리하고 끄기 설정은 유지한다", async () => {
  localStorage.setItem("oioi:push-installation:v1", id);
  localStorage.setItem("oioi:push-disabled:v1", "true");
  server.use(
    handlers.delete(
      "*/api/admin/push-installations",
      () => new HttpResponse(null, { status: 204 }),
    ),
  );
  const tree = (value: typeof config | null) => (
    <queryFixture.wrapper>
      <NotificationProvider accountId={id} config={value}>
        <Probe />
      </NotificationProvider>
    </queryFixture.wrapper>
  );
  const { rerender } = render(tree(null));
  expect(localStorage.getItem("oioi:push-installation:v1")).toBeNull();
  expect(localStorage.getItem("oioi:push-registered:v1")).toBe("true");
  rerender(tree(config));
  await waitFor(() => expect(localStorage.getItem("oioi:push-registered:v1")).toBeNull());
  expect(localStorage.getItem("oioi:push-disabled:v1")).toBe("true");
  expect(http.delete).toHaveBeenCalledExactlyOnceWith("/api/admin/push-installations");
  expect(mocks.connect).not.toHaveBeenCalled();
});

function mount() {
  return render(
    <queryFixture.wrapper>
      <NotificationProvider accountId={id} config={config}>
        <InboxPushControl />
      </NotificationProvider>
    </queryFixture.wrapper>,
  );
}
it("알림함에서 등록 실패와 해제 불명을 꺼짐과 구별하고 해당 단계만 다시 실행한다", async () => {
  server.use(
    handlers.put("*/api/admin/push-installations", () => HttpResponse.error(), { once: true }),
    handlers.delete("*/api/admin/push-installations", () => HttpResponse.error(), { once: true }),
    handlers.delete(
      "*/api/admin/push-installations",
      () => new HttpResponse(null, { status: 204 }),
    ),
  );
  mount();
  const button = (name: string) => screen.findByRole("button", { name });
  expect((await screen.findByRole("alert")).textContent).toContain("등록을 확인하지 못했습니다");
  expect(screen.queryByText("브라우저 알림 켜기")).toBeNull();
  expect(http.put).toHaveBeenCalledOnce();
  fireEvent.click(await button("다시 등록"));
  fireEvent.click(await button("브라우저 알림 끄기"));
  expect((await screen.findByRole("alert")).textContent).toContain("해제를 확인하지 못했습니다");
  expect(screen.queryByText("브라우저 알림 켜기")).toBeNull();
  fireEvent.click(await button("다시 해제"));
  await button("브라우저 알림 켜기");
  expect(http.put).toHaveBeenCalledTimes(2);
  expect(http.delete).toHaveBeenCalledTimes(2);
  expect(mocks.toast.error).not.toHaveBeenCalled();
});

it.each(["unsupported", "denied"])(
  "사용할 수 없는 상태 %s를 구분하고 등록을 시도하지 않는다",
  async (problem) => {
    if (problem === "unsupported")
      mocks.connect.mockRejectedValueOnce(new Error("PUSH_UNSUPPORTED"));
    else vi.stubGlobal("Notification", { permission: "denied" });
    mount();
    await screen.findByText(problem === "unsupported" ? /지원하지 않습니다/ : /차단했습니다/);
    expect(screen.queryByRole("button")).toBeNull();
    expect(http.put).not.toHaveBeenCalled();
  },
);

it("권한 창과 탭 복귀가 겹쳐도 한 번만 등록하며, 이전 세션의 허용 응답은 무시한다", async () => {
  const permission = Promise.withResolvers<NotificationPermission>();
  const requestPermission = vi.fn(() => permission.promise);
  vi.stubGlobal("Notification", { permission: "default", requestPermission });
  const view = mount();
  await screen.findByText("브라우저 알림 켜기");
  expect(requestPermission).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "브라우저 알림 켜기" }));
  fireEvent(window, new Event("focus"));
  expect(requestPermission).toHaveBeenCalledOnce();
  view.unmount();
  await act(async () => permission.resolve("granted"));
  expect(http.put).not.toHaveBeenCalled();
});

it("세션 확인 중 알림함과 푸시 동기화를 닫고 같은 계정 확인 후 다시 사용할 수 있다", async () => {
  server.use(
    handlers.get("*/api/admin/notifications", () =>
      HttpResponse.json({ items: [], nextCursor: null, unreadCount: 1 }),
    ),
  );
  const tree = () => (
    <queryFixture.wrapper>
      <NotificationProvider accountId={id} config={config}>
        <NotificationBell />
      </NotificationProvider>
    </queryFixture.wrapper>
  );
  const view = render(tree());
  const bell = { name: "알림, 읽지 않은 알림 1개" };
  fireEvent.click(await screen.findByRole("button", bell));
  await screen.findByRole("button", { name: "모두 읽음" });
  expect(http.put).toHaveBeenCalledOnce();
  const signal = mocks.connect.mock.calls[0]![2] as AbortSignal;
  for (const status of ["checking", "failed"]) {
    mocks.status = status;
    view.rerender(tree());
    expect(signal.aborted).toBe(true);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", bell)).toBeNull();
    fireEvent(window, new Event("focus"));
    fireEvent(window, new Event("online"));
    expect(mocks.connect).toHaveBeenCalledOnce();
    expect(http.delete).not.toHaveBeenCalled();
  }
  mocks.status = "ready";
  view.rerender(tree());
  await screen.findByRole("button", bell);
  expect(screen.queryByRole("dialog")).toBeNull();
  await waitFor(() => expect(http.put).toHaveBeenCalledTimes(2));
});

it("전경 토스트 읽음 응답 유실 시 상태만 갱신하고 세션 종료 뒤 토스트의 이동을 차단한다", async () => {
  const item = {
    id,
    resourceId: id,
    resourceType: "WAVEFORM_JOB",
    type: "WAVEFORM_SUCCEEDED",
    title: "파형 생성 완료",
    createdAt: "2026-12-01T00:00:00.000Z",
    readAt: null,
    href: `/admin/waveform-jobs/${id}`,
  };
  server.use(
    handlers.get("*/api/admin/notifications/:id", () => HttpResponse.json(item)),
    handlers.patch("*/api/admin/notifications/:id/read", () => HttpResponse.error()),
  );
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  const mark = vi.spyOn(http, "patch");
  const refresh = vi.spyOn(client, "invalidateQueries");
  const view = mount();
  await screen.findByText("브라우저 알림 끄기");
  const listener = mocks.connect.mock.calls[0]![1].onMessage;
  listener({ data: { notificationId: id } });
  await waitFor(() => expect(mocks.toast.success).toHaveBeenCalledOnce());
  refresh.mockClear();
  const action = mocks.toast.success.mock.calls[0]![1].action;
  action.onClick();
  action.onClick();
  await waitFor(() =>
    expect(mocks.toast.error).toHaveBeenCalledWith(expect.stringContaining("읽음 처리 결과")),
  );
  expect(mark).toHaveBeenCalledOnce();
  expect(refresh).toHaveBeenCalledExactlyOnceWith({ queryKey: ["notification", id] });
  expect(mocks.router.push).not.toHaveBeenCalled();
  view.unmount();
  expect(mocks.toast.dismiss).toHaveBeenCalledWith(id);
  action.onClick();
  expect(mark).toHaveBeenCalledOnce();
});
