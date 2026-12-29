import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { ConsoleSessionBoundary } from "@/features/auth";

import { http } from "@/shared/api/http-client";
import { ApiError } from "@/shared/api/http-errors";

import { AuditHistory } from "./AuditHistory";

vi.mock("@/features/auth/api/actions", () => ({ signIn: vi.fn(), signOut: vi.fn() }));

const id = "019a0170-0000-7000-8000-000000000001";
const at = "2026-12-26T10:31:14.123456Z";
const row = {
  id,
  at,
  origin: "audit",
  action: "admins.response",
  outcome: "responded",
  actor: { kind: "console", accountId: id },
  target: { kind: "admins" },
  evidence: { count: 0, invitationCount: 1, source: "automatic" },
};
const data = { items: [row], nextCursor: null };
const initial = { accountId: id, rules: [{ action: "manage", subject: "all" }] };
const load = vi.fn();
function show() {
  vi.spyOn(http, "get").mockImplementation((path, options) =>
    path === "/api/auth/ability"
      ? Promise.resolve(initial)
      : load(options?.searchParams, options?.headers),
  );
  render(
    <ConsoleSessionBoundary linked initial={initial}>
      <AuditHistory />
    </ConsoleSessionBoundary>,
  );
}
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  load.mockReset();
});

it("상세는 추가 조회 없이 열고 다음 페이지와 조건 변경 시 폐기한다", async () => {
  const cursor = [at, id, "audit"].join("~");
  load
    .mockResolvedValueOnce({ ...data, nextCursor: cursor })
    .mockResolvedValueOnce(data)
    .mockResolvedValue({ items: [], nextCursor: null });
  show();
  fireEvent.click(await screen.findByRole("button", { name: "관리자 목록 조회 상세" }));
  expect(screen.getByText("자동 재조회")).not.toBeNull();
  expect(load).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  await screen.findByText("2페이지");
  expect(screen.queryByText("자동 재조회")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "콘텐츠" }));
  await screen.findByText("이 범위에 표시할 기록이 없습니다.");
  expect(load.mock.calls.map(([params]) => params)).toEqual([
    { scope: "all" },
    { scope: "all", cursor },
    { scope: "content" },
  ]);
});

it("재조회 실패 시 직전 내용을 숨기고 수동 재시도와 거절을 구분한다", async () => {
  load
    .mockResolvedValueOnce(data)
    .mockRejectedValueOnce(new Error("private"))
    .mockRejectedValueOnce(new ApiError(403, { code: "FORBIDDEN", message: "private" }));
  show();
  await screen.findByText("관리자 목록 조회");
  fireEvent.click(screen.getByRole("button", { name: "새로고침" }));
  const retry = await screen.findByRole("button", { name: "다시 시도" });
  expect(screen.queryByText("관리자 목록 조회")).toBeNull();
  fireEvent.click(retry);
  await screen.findByText("슈퍼관리자만 감사 이력을 볼 수 있습니다.");
  expect(load.mock.calls.map(([, headers]) => headers["X-Console-Query-Source"])).toEqual([
    "direct",
    "direct",
    "retry",
  ]);
  expect(screen.queryByText("private")).toBeNull();
  expect(screen.getByRole("link", { name: "Console 홈으로 이동" }).getAttribute("href")).toBe("/");
  expect(screen.queryByText("다시 로그인")).toBeNull();
  await act(async () => {
    fireEvent(window, new PageTransitionEvent("pageshow", { persisted: true }));
  });
  await screen.findByText("슈퍼관리자만 감사 이력을 볼 수 있습니다.");
  expect(load).toHaveBeenCalledTimes(3);
});

it("세션을 재확인할 때 상세와 커서를 버리고 같은 조건의 첫 페이지부터 조회한다", async () => {
  const cursor = [at, id, "audit"].join("~");
  load.mockResolvedValue({ ...data, nextCursor: cursor });
  show();
  fireEvent.click(await screen.findByRole("checkbox"));
  fireEvent.click(await screen.findByRole("button", { name: "다음" }));
  await screen.findByText("2페이지");
  fireEvent.click(screen.getByRole("button", { name: "관리자 목록 조회 상세" }));
  await screen.findByText("자동 재조회");
  fireEvent(window, new PageTransitionEvent("pagehide", { persisted: true }));
  expect(screen.queryByText("자동 재조회")).toBeNull();
  expect(screen.queryByRole("list")).toBeNull();
  fireEvent(window, new PageTransitionEvent("pageshow", { persisted: true }));
  await screen.findByText("1페이지");
  expect(screen.getByRole("checkbox")).toHaveProperty("checked", true);
  expect(screen.queryByText("자동 재조회")).toBeNull();
  expect(load.mock.calls.at(-1)?.[0]).toEqual({ scope: "all", reads: "include" });
});

it("요청 제한을 받은 뒤 수동 조회에서 로그인이 필요하면 인증 화면으로 안내한다", async () => {
  load
    .mockRejectedValueOnce(new ApiError(429, { code: "OTP_RATE_LIMITED", message: "private" }, 17))
    .mockRejectedValueOnce(new ApiError(401, { code: "UNAUTHENTICATED", message: "private" }));
  show();
  expect((await screen.findByRole("alert")).textContent).toContain("17초");
  fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
  expect((await screen.findByRole("link", { name: "다시 로그인" })).getAttribute("href")).toBe(
    "/admin-access",
  );
  expect(load).toHaveBeenCalledTimes(2);
});
