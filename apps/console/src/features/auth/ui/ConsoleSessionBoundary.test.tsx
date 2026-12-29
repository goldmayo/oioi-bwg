import { useQueryClient } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { announceSessionChange, logoutAdmin } from "@/entities/console-admin";

import { http } from "@/shared/api/http-client";
import { ClientTransportError } from "@/shared/api/http-errors";

import { getCurrentAbility } from "../api/api";
import { useAdminReauthentication } from "../model/use-admin-reauthentication";

import { ConsoleSessionBoundary } from "./ConsoleSessionBoundary";

vi.mock("../api/api", () => ({ abilityPath: "/api/auth/ability", getCurrentAbility: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

const first = "019a0170-0000-7000-8000-000000000001";
const second = "019a0170-0000-7000-8000-000000000002";
const rules = [{ action: ["read", "update"], subject: "HomeCarousel" }];

function Editor() {
  const client = useQueryClient();
  const key = ["private"];
  return (
    <input
      aria-label="초안"
      defaultValue={client.getQueryData<string>(key) ?? ""}
      onChange={(e) => client.setQueryData(key, e.target.value)}
    />
  );
}
function view(accountId: string, grants = rules) {
  return (
    <ConsoleSessionBoundary linked initial={{ accountId, rules: grants }}>
      <Editor />
    </ConsoleSessionBoundary>
  );
}

it("동일한 화면을 갱신할 때만 로컬 입력을 보존하고 계정 또는 권한이 바뀌면 캐시도 교체한다", () => {
  const { rerender } = render(view(first));
  const input = () => screen.getByRole("textbox") as HTMLInputElement;
  fireEvent.change(input(), { target: { value: "첫 계정" } });
  rerender(view(first));
  expect(input().value).toBe("첫 계정");
  rerender(view(second));
  expect(input().value).toBe("");
  fireEvent.change(input(), { target: { value: "두 번째 계정" } });
  rerender(view(second, [{ action: ["read"], subject: "HomeCarousel" }]));
  expect(input().value).toBe("");
});

it("로그인 전환 전에 시작된 조회는 취소하고 새 계정의 응답만 반영한다", async () => {
  const reload = vi.fn();
  vi.stubGlobal("location", { reload });
  vi.mocked(getCurrentAbility)
    .mockImplementationOnce(() => new Promise(() => {}))
    .mockResolvedValueOnce({ accountId: second, rules });
  render(view(first));
  fireEvent(window, new PageTransitionEvent("pageshow", { persisted: true }));
  const signal = vi.mocked(getCurrentAbility).mock.calls[0]![0]!;
  expect(signal.aborted).toBe(false);
  announceSessionChange();
  await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
  expect(signal.aborted).toBe(true);
  await waitFor(() => expect(reload).toHaveBeenCalledOnce());
  expect(getCurrentAbility).toHaveBeenCalledTimes(2);
});

it("기존 인증 세션이 만료돼도 같은 계정으로 다시 로그인하면 초안이 유지된다", async () => {
  vi.mocked(getCurrentAbility)
    .mockResolvedValueOnce({ accountId: null, rules: [] })
    .mockResolvedValueOnce({ accountId: first, rules });
  render(
    <ConsoleSessionBoundary linked={false} initial={{ accountId: first, rules }}>
      <Editor />
    </ConsoleSessionBoundary>,
  );
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "초안 유지" } });
  await act(async () => {
    fireEvent(window, new PageTransitionEvent("pageshow", { persisted: true }));
  });
  announceSessionChange();
  await waitFor(() => expect(getCurrentAbility).toHaveBeenCalledTimes(2));
  expect(screen.getByRole("textbox")).toHaveProperty("value", "초안 유지");
});

it("오류 본문이 계약을 벗어나도 권한 재검사에서 403이면 화면을 폐기한다", async () => {
  const reload = vi.fn();
  vi.stubGlobal("location", { reload });
  vi.mocked(getCurrentAbility).mockRejectedValueOnce(
    new ClientTransportError("HTTP_ERROR", "거절", 403),
  );
  render(view(first));
  announceSessionChange();
  await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
  expect(getCurrentAbility).toHaveBeenCalledOnce();
  await waitFor(() => expect(reload).toHaveBeenCalledOnce());
});

it.each([401, 403])(
  "HTTP %i 발생 시 세션 경계와 재인증 폼은 한 번의 권한 조회를 공유한다",
  async (status) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          {
            code: status === 401 ? "UNAUTHENTICATED" : "FORBIDDEN",
            message: "거절",
          },
          { status },
        ),
      ),
    );
    vi.mocked(getCurrentAbility).mockImplementation(() => new Promise(() => {}));
    const { result } = renderHook(useAdminReauthentication, {
      wrapper: ({ children }) => (
        <ConsoleSessionBoundary linked={false} initial={{ accountId: first, rules }}>
          {children}
        </ConsoleSessionBoundary>
      ),
    });
    await act(async () => {
      await http
        .postVoid("https://example.test/api/admin/songs")
        .catch(result.current.handleMutationError);
    });
    expect(getCurrentAbility).toHaveBeenCalledOnce();
    expect(result.current.requiresReauthentication).toBe(status === 401);
  },
);

it("로그아웃 응답 유실 뒤 세션 종료가 확인되면 재전송 없이 화면과 계정 캐시를 비운다", async () => {
  const reload = vi.fn();
  vi.stubGlobal("location", { reload });
  const send = vi
    .spyOn(http, "postVoid")
    .mockRejectedValueOnce(new ClientTransportError("NETWORK_ERROR", "offline"));
  vi.mocked(getCurrentAbility).mockResolvedValueOnce({ accountId: null, rules: [] });
  const { result, rerender } = renderHook(useQueryClient, {
    wrapper: ({ children }) => (
      <ConsoleSessionBoundary linked initial={{ accountId: first, rules }}>
        <Editor />
        {children}
      </ConsoleSessionBoundary>
    ),
  });
  const client = result.current;
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "이전 입력" } });
  expect(client.getQueryData(["private"])).toBe("이전 입력");
  await expect(logoutAdmin()).rejects.toThrow("offline");
  await waitFor(() => expect(reload).toHaveBeenCalledOnce());
  // 페이지 이동이 늦어져 같은 RSC 입력이 다시 전달돼도 폐기한 화면을 복원하면 안 된다.
  rerender();
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(client.getQueryCache().getAll()).toHaveLength(0);
  expect(getCurrentAbility).toHaveBeenCalledOnce();
  expect(send).toHaveBeenCalledOnce();
  send.mockRestore();
});

it("저장 요청 전에도 세션 만료를 확인하면 복구를 안내한다", async () => {
  vi.mocked(getCurrentAbility).mockResolvedValueOnce({ accountId: null, rules: [] });
  const { result } = renderHook(useAdminReauthentication, {
    wrapper: ({ children }) => (
      <ConsoleSessionBoundary linked={false} initial={{ accountId: first, rules }}>
        {children}
      </ConsoleSessionBoundary>
    ),
  });
  expect(result.current.requiresReauthentication).toBe(false);
  announceSessionChange();
  await waitFor(() => expect(result.current.requiresReauthentication).toBe(true));
  expect(getCurrentAbility).toHaveBeenCalledOnce();
});
