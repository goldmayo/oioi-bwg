import { type AdminOverview, adminOverviewSchema } from "@oioi-bwg/contracts/console-admin";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { ConsoleSessionBoundary } from "@/features/auth";

import { announceSessionChange } from "@/entities/console-admin";

import { http } from "@/shared/api/http-client";
import { ApiError } from "@/shared/api/http-errors";
import { useMediaQuery } from "@/shared/model/useMediaQuery";

import { AdminAccounts } from "./AdminAccounts";

const { send, load, toast } = vi.hoisted(() => ({
  send: vi.fn(),
  load: vi.fn(),
  toast: { error: vi.fn(), success: vi.fn() },
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/shared/model/useMediaQuery", () => ({ useMediaQuery: vi.fn(() => false) }));
vi.mock("@/features/auth/api/actions", () => ({ signIn: vi.fn(), signOut: vi.fn() }));
const id = "019a0170-0000-7000-8000-000000000001";
const initial = { accountId: id, rules: [{ action: "manage", subject: "all" }] };
const ability = vi.fn();
const overview = {
  members: [
    { userId: id, email: "ad***@e***", role: "editor" },
    {
      userId: "019a0170-0000-7000-8000-000000000002",
      email: "su***@e***",
      role: "super_admin",
    },
  ],
  invitations: [{ id, email: "in***@e***", role: "editor", expiresAt: "2027-01-01T00:00:00.000Z" }],
};
type Permission = AdminOverview["roles"][number]["permission"];
function show(permission: Permission = { HomeCarousel: ["read"] }) {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  load.mockResolvedValue(
    adminOverviewSchema.parse({ ...overview, roles: [{ id, role: "editor", permission }] }),
  );
  send.mockResolvedValue({ targetId: id });
  vi.spyOn(http, "post").mockImplementation((_path, options) => send(options?.json));
  ability.mockResolvedValue(initial);
  vi.spyOn(http, "get").mockImplementation((path, options) =>
    path === "/api/auth/ability" ? ability() : load(options?.signal, options?.headers),
  );
  const tree = () => (
    <ConsoleSessionBoundary linked initial={initial}>
      <AdminAccounts />
    </ConsoleSessionBoundary>
  );
  const { rerender } = render(tree());
  return () => rerender(tree());
}
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

it("목록 머리글의 초대 동작은 역할 선택 전에는 요청을 보내지 않는다", async () => {
  show();
  const heading = screen.getByRole("heading", { name: "관리자 계정" });
  const header = within(heading.closest("header")!);
  fireEvent.click(await header.findByRole("button", { name: "관리자 초대" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.change(dialog.getByLabelText("이메일"), { target: { value: "invite@example.test" } });
  fireEvent.click(dialog.getByRole("button", { name: "초대 메일 보내기" }));
  expect((await dialog.findByRole("alert")).textContent).toContain("역할을 선택");
  expect(send).not.toHaveBeenCalled();
});

it("이메일 열을 늘린 뒤 모바일로 전환해도 역할과 관리 동작이 남는다", async () => {
  vi.mocked(useMediaQuery).mockReturnValue(true);
  const resize = show();
  const handle = await screen.findByRole("separator", { name: "이메일 크기 조절" });
  fireEvent.keyDown(handle, { key: "ArrowRight" });
  expect(handle.getAttribute("aria-valuenow")).toBe("288");
  vi.mocked(useMediaQuery).mockReturnValue(false);
  resize();
  expect(screen.getByRole("table").style.minWidth).toBe("280px");
  expect(screen.getByText("editor")).toBeTruthy();
  expect(screen.getByRole("button", { name: "회수" })).toBeTruthy();
});

it("같은 세션에서 탭마다 페이지를 유지하고 정렬을 바꾸면 첫 페이지부터 본다", async () => {
  load.mockResolvedValueOnce(
    adminOverviewSchema.parse({
      ...overview,
      members: Array.from({ length: 21 }, (_, index) => ({
        ...overview.members[0],
        userId: `019a0170-0000-7000-8000-${String(index + 1).padStart(12, "0")}`,
      })),
      roles: [{ id, role: "editor", permission: { HomeCarousel: ["read"] } }],
    }),
  );
  show();
  fireEvent.click(await screen.findByRole("button", { name: "마지막 페이지" }));
  await screen.findByText("21–21 / 21개");
  expect(screen.getByText("#00000021")).toBeTruthy();
  expect(screen.queryByRole("checkbox")).toBeNull();
  fireEvent.mouseDown(screen.getByRole("tab", { name: /초대 대기/ }), { button: 0 });
  expect(screen.getByText("in***@e***")).toBeTruthy();
  fireEvent.mouseDown(screen.getByRole("tab", { name: /계정/ }), { button: 0 });
  expect(screen.getByText("21–21 / 21개")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /이메일/ }));
  await screen.findByText("1–10 / 21개");
  expect(load).toHaveBeenCalledOnce();
});

it("슈퍼 관리자를 보호하고 회수 확인 전에 변경을 보내지 않는다", async () => {
  show();
  const row = (await screen.findByText("보호됨")).closest("tr")!;
  expect(within(row).queryByRole("button")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "회수" }));
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByText(/ad\*\*\*@e\*\*\*/)).toBeTruthy();
  expect(send).not.toHaveBeenCalled();
  fireEvent.click(dialog.getByRole("button", { name: "역할 회수" }));
  await waitFor(() => expect(send).toHaveBeenCalledWith({ action: "revoke", userId: id }));
});

it("역할에 조회 권한을 유지하고 사용 중인 역할의 삭제를 막는다", async () => {
  show();
  fireEvent.mouseDown(await screen.findByRole("tab", { name: /역할/ }), { button: 0 });
  expect(screen.getByText("사용 중")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "삭제" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "수정" }));
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByLabelText("홈 캐러셀 조회").getAttribute("aria-checked")).toBe("true");
  fireEvent.click(dialog.getByLabelText("초안 저장"));
  fireEvent.click(dialog.getByRole("button", { name: "권한 수정" }));
  await waitFor(() =>
    expect(send).toHaveBeenCalledWith({
      action: "updateRole",
      role: "editor",
      permission: { HomeCarousel: ["read", "update"] },
    }),
  );
});

it("역할을 만들 때 캐러셀 조회를 끄면 그에 딸린 작업만 해제한다", async () => {
  show();
  fireEvent.mouseDown(await screen.findByRole("tab", { name: /역할/ }), { button: 0 });
  fireEvent.click(screen.getByRole("button", { name: "역할 만들기" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.change(dialog.getByLabelText("역할 이름"), { target: { value: "media" } });
  fireEvent.click(dialog.getByLabelText("초안 저장"));
  fireEvent.click(dialog.getByLabelText(/파형 조회/));
  fireEvent.click(dialog.getByLabelText("홈 캐러셀 조회"));
  fireEvent.click(dialog.getByLabelText("홈 캐러셀 조회"));
  fireEvent.click(dialog.getByLabelText("이미지 업로드"));
  fireEvent.click(dialog.getByRole("button", { name: "역할 만들기" }));
  await waitFor(() =>
    expect(send).toHaveBeenCalledWith({
      action: "createRole",
      role: "media",
      permission: { HomeCarousel: ["read", "upload"], WaveformSource: ["read", "register"] },
    }),
  );
});

it.each([
  { HomeCarousel: ["read"] },
  { HomeCarousel: ["read", "update"] },
  { HomeCarousel: ["upload", "read"] },
  { HomeCarousel: ["read", "update", "upload"] },
  { WaveformSource: ["read", "register"] },
  { HomeCarousel: ["read"], WaveformSource: ["read", "register"] },
  { HomeCarousel: ["read", "update"], WaveformSource: ["register", "read"] },
  { HomeCarousel: ["read", "upload"], WaveformSource: ["read", "register"] },
  { HomeCarousel: ["read", "update", "upload"], WaveformSource: ["read", "register"] },
] satisfies Permission[])(
  "기존 권한을 다시 저장해도 목록과 순서가 보존된다 %j",
  async (permission) => {
    show(permission);
    fireEvent.mouseDown(await screen.findByRole("tab", { name: /역할/ }), { button: 0 });
    fireEvent.click(screen.getByRole("button", { name: "수정" }));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "권한 수정" }));
    await waitFor(() =>
      expect(send).toHaveBeenCalledWith({ action: "updateRole", role: "editor", permission }),
    );
  },
);

it("파형 전용 역할에서 캐러셀 권한을 제외하고 빈 권한은 막는다", async () => {
  show({ HomeCarousel: ["read", "upload", "update"] });
  fireEvent.mouseDown(await screen.findByRole("tab", { name: /역할/ }), { button: 0 });
  fireEvent.click(screen.getByRole("button", { name: "수정" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.click(dialog.getByLabelText("홈 캐러셀 조회"));
  expect(dialog.getByLabelText("초안 저장").hasAttribute("disabled")).toBe(true);
  expect(dialog.getByLabelText("이미지 업로드").getAttribute("aria-checked")).toBe("false");
  const save = dialog.getByRole("button", { name: "권한 수정" });
  fireEvent.click(save);
  expect((await dialog.findByRole("alert")).textContent).toContain("하나 이상");
  expect(send).not.toHaveBeenCalled();
  fireEvent.click(dialog.getByLabelText(/파형 조회/));
  fireEvent.click(save);
  await waitFor(() =>
    expect(send).toHaveBeenCalledWith({
      action: "updateRole",
      role: "editor",
      permission: { WaveformSource: ["read", "register"] },
    }),
  );
});

async function openResend() {
  fireEvent.mouseDown(await screen.findByRole("tab", { name: /초대 대기/ }), { button: 0 });
  fireEvent.click(screen.getByRole("button", { name: "재발송" }));
  return within(screen.getByRole("dialog")).getByRole("button", { name: "초대 링크 재발급" });
}

it("역할 변경 응답을 잃어도 편집한 권한을 유지한다", async () => {
  show();
  send.mockRejectedValueOnce(new Error("offline"));
  fireEvent.mouseDown(await screen.findByRole("tab", { name: /역할/ }), { button: 0 });
  fireEvent.click(screen.getByRole("button", { name: "수정" }));
  fireEvent.click(screen.getByLabelText("초안 저장"));
  fireEvent.click(screen.getByRole("button", { name: "권한 수정" }));
  expect((await screen.findByRole("alert")).textContent).toContain(
    "변경 결과를 확인하지 못했습니다.",
  );
  expect(screen.getByLabelText("초안 저장").getAttribute("aria-checked")).toBe("true");
  expect(send).toHaveBeenCalledOnce();
});

it("기존 링크 무효화를 먼저 알리고 초대 ID로 한 번만 재발급한다", async () => {
  show();
  send.mockResolvedValueOnce({ targetId: id, delivery: "failed" });
  const confirm = await openResend();
  expect(screen.getByText(/원래 초대자만.*이전 링크는 무효/)).toBeTruthy();
  expect(send).not.toHaveBeenCalled();
  fireEvent.click(confirm);
  await waitFor(() => expect(send).toHaveBeenCalledWith({ action: "resend", invitationId: id }));
  expect((await screen.findByRole("alert")).textContent).toContain(
    "재발급했습니다. 메일 전달 여부",
  );
  expect(screen.getByRole("link", { name: "감사 이력" }).getAttribute("href")).toBe("/admin-audit");
  expect(screen.getByText(/기존 연락 수단으로 수신 여부/)).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(load).toHaveBeenCalledTimes(2);
  expect(send).toHaveBeenCalledOnce();
  expect(toast.error).not.toHaveBeenCalled();
  expect(toast.success).not.toHaveBeenCalled();
});

it("접수 확인 뒤 목록 갱신만 실패해도 접수 사실을 유지하고 조회만 다시 한다", async () => {
  show();
  send.mockResolvedValueOnce({ targetId: id, delivery: "submitted" });
  const confirm = await openResend();
  load.mockRejectedValueOnce(new Error("offline"));
  fireEvent.click(confirm);
  await screen.findByText(/메일 발송 요청이 접수됐습니다. 실제 수신 여부/);
  expect(screen.queryByRole("tablist")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
  await screen.findByText("in***@e***");
  expect(load).toHaveBeenCalledTimes(3);
  expect(send).toHaveBeenCalledOnce();
});

it.each([
  new ApiError(500, { code: "INTERNAL_SERVER_ERROR", message: "오류" }),
  new Error("offline"),
])("응답 불명 시 목록을 다시 불러와도 변경을 반복하지 않는다 %s", async (failure) => {
  show();
  send.mockRejectedValueOnce(failure);
  fireEvent.click(await openResend());
  expect((await screen.findByRole("alert")).textContent).toContain("재발급됐을 수 있습니다");
  expect(screen.getByText(/이미 가입했다면/)).toBeTruthy();
  expect(load).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "목록 다시 불러오기" }));
  await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  expect(load.mock.calls[1]![1]).toEqual({ "X-Console-Query-Source": "direct" });
  expect(send).toHaveBeenCalledOnce();
  expect(toast.success).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "안내 닫기" }));
  expect(screen.queryByRole("alert")).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "재발송" }));
});

it.each([
  [new ApiError(401, { code: "UNAUTHENTICATED", message: "인증" }), "15분 이내"],
  [new ApiError(403, { code: "FORBIDDEN", message: "거절" }), "권한과 대상"],
  [new ApiError(429, { code: "OTP_RATE_LIMITED", message: "제한" }, 37), "37초 후"],
  [new ApiError(429, { code: "OTP_RATE_LIMITED", message: "제한" }), "잠시 후"],
] as const)("관리자 변경 거절 시 필요한 조치만 안내한다 %s", async (error, hint) => {
  show();
  send.mockRejectedValueOnce(error);
  const confirm = await openResend();
  fireEvent.click(confirm);
  const dialog = within(screen.getByRole("dialog"));
  expect((await dialog.findByRole("alert")).textContent).toContain(hint);
  expect(document.activeElement).toBe(dialog.getByRole("alert"));
  if (error.status === 401) {
    expect(dialog.getByRole("link", { name: "다시 로그인" }).getAttribute("href")).toBe(
      "/admin-access",
    );
    expect(confirm.hasAttribute("disabled")).toBe(true);
  } else expect(dialog.queryByRole("link")).toBeNull();
  expect(send).toHaveBeenCalledOnce();
  expect(load).toHaveBeenCalledOnce();
});

it("세션 재확인 전에 보낸 초대의 늦은 응답으로 이전 결과를 복원하지 않는다", async () => {
  show();
  const response = Promise.withResolvers<unknown>();
  send.mockReturnValueOnce(response.promise);
  const confirm = await openResend();
  fireEvent.click(confirm);
  await waitFor(() => expect(send).toHaveBeenCalledOnce());
  expect(confirm.hasAttribute("disabled")).toBe(true);
  fireEvent(window, new PageTransitionEvent("pagehide", { persisted: true }));
  expect(screen.queryByRole("dialog")).toBeNull();
  await act(async () => response.resolve({ targetId: id, delivery: "failed" }));
  fireEvent(window, new PageTransitionEvent("pageshow", { persisted: true }));
  await screen.findByText("in***@e***");
  expect(screen.queryByText(/메일 전달 여부/)).toBeNull();
  expect(send).toHaveBeenCalledOnce();
  expect(load).toHaveBeenCalledTimes(2);
});

it("조회가 거절되면 관리 동작을 표시하지 않는다", async () => {
  load.mockRejectedValueOnce(new ApiError(403, { code: "FORBIDDEN", message: "거절" }));
  show();
  expect((await screen.findByRole("alert")).textContent).toContain("슈퍼 관리자");
  expect(screen.getByRole("link", { name: "콘솔 첫 화면으로" }).getAttribute("href")).toBe("/");
  expect(screen.queryByText("다시 로그인")).toBeNull();
  expect(screen.queryByRole("tablist")).toBeNull();
});

it("조회 실패를 자동 재시도하지 않고 버튼으로 다시 요청한 경우에만 retry로 구분한다", async () => {
  load.mockRejectedValueOnce(new Error("unavailable"));
  show();
  const retry = await screen.findByRole("button", { name: "다시 시도" });
  expect(load).toHaveBeenCalledOnce();
  fireEvent.click(retry);
  await screen.findByText("보호됨");
  expect(load.mock.calls.map(([, headers]) => headers)).toEqual([
    { "X-Console-Query-Source": "direct" },
    { "X-Console-Query-Source": "retry" },
  ]);
});

it("페이지를 떠나면 초대 입력과 목록을 지우고 복원 시 세션 확인 후 한 번만 다시 읽는다", async () => {
  const check = Promise.withResolvers<typeof initial>();
  ability.mockReturnValueOnce(check.promise);
  show();
  fireEvent.click(await screen.findByRole("button", { name: "관리자 초대" }));
  fireEvent.change(screen.getByLabelText("이메일"), { target: { value: "draft@example.test" } });
  fireEvent(window, new PageTransitionEvent("pagehide", { persisted: true }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByText("보호됨")).toBeNull();
  fireEvent(window, new PageTransitionEvent("pageshow", { persisted: true }));
  expect(ability).toHaveBeenCalledOnce();
  expect(load).toHaveBeenCalledOnce();
  await act(async () => check.resolve(initial));
  fireEvent.click(await screen.findByRole("button", { name: "관리자 초대" }));
  expect(screen.getByLabelText("이메일")).toHaveProperty("value", "");
  expect(load.mock.calls.map(([, headers]) => headers)).toEqual([
    { "X-Console-Query-Source": "direct" },
    { "X-Console-Query-Source": "automatic" },
  ]);
  expect(send).not.toHaveBeenCalled();
});

it.each([
  { ...initial, accountId: overview.members[1]!.userId },
  { ...initial, rules: [] },
])("계정 전환 또는 회수 중에는 이전 목록 요청을 취소하고 새 조회를 막는다 %j", async (next) => {
  const reload = vi.fn();
  vi.stubGlobal("location", { reload });
  load.mockReturnValueOnce(new Promise(() => {}));
  const check = Promise.withResolvers<typeof initial>();
  ability.mockReturnValueOnce(check.promise);
  show();
  const signal = load.mock.calls[0]![0] as AbortSignal;
  announceSessionChange();
  await waitFor(() => expect(signal.aborted).toBe(true));
  await act(async () => check.resolve(next));
  await waitFor(() => expect(reload).toHaveBeenCalledOnce());
  expect(load).toHaveBeenCalledOnce();
  expect(screen.queryByRole("tablist")).toBeNull();
});

it("탭 복귀 후 세션 확인 실패 시 목록과 자동 재조회를 차단한다", async () => {
  ability.mockRejectedValueOnce(new Error("offline"));
  show();
  fireEvent.click(await screen.findByRole("button", { name: "관리자 초대" }));
  fireEvent.change(screen.getByLabelText("이메일"), { target: { value: "draft@example.test" } });
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  fireEvent(document, new Event("visibilitychange", { bubbles: true }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(ability).not.toHaveBeenCalled();
  hidden.mockReturnValue(false);
  fireEvent(document, new Event("visibilitychange", { bubbles: true }));
  expect((await screen.findByRole("alert")).textContent).toContain("로그인 상태");
  expect(screen.queryByRole("tablist")).toBeNull();
  expect(load).toHaveBeenCalledOnce();
});

it("같은 계정으로 탭에 복귀하면 역할 수정 초안은 유지한다", async () => {
  show();
  fireEvent.mouseDown(await screen.findByRole("tab", { name: /역할/ }), { button: 0 });
  fireEvent.click(screen.getByRole("button", { name: "수정" }));
  fireEvent.click(screen.getByLabelText("초안 저장"));
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  fireEvent(document, new Event("visibilitychange", { bubbles: true }));
  hidden.mockReturnValue(false);
  await act(async () => {
    fireEvent(document, new Event("visibilitychange", { bubbles: true }));
  });
  expect(ability).toHaveBeenCalledOnce();
  expect(screen.getByLabelText("초안 저장").getAttribute("aria-checked")).toBe("true");
  expect(send).not.toHaveBeenCalled();
});
