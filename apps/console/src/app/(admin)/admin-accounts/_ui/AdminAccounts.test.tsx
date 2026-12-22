import { type AdminOverview, adminOverviewSchema } from "@oioi-bwg/contracts/console-admin";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { ApiError } from "@/shared/api/http-errors";

import { AdminAccounts } from "./AdminAccounts";

const { send, load, toast } = vi.hoisted(() => ({
  send: vi.fn(),
  load: vi.fn(),
  toast: { error: vi.fn(), success: vi.fn() },
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/shared/model/useMediaQuery", () => ({ useMediaQuery: () => false }));
vi.mock("@/entities/console-admin", () => ({
  adminOverviewOptions: () => ({ queryKey: ["admins"], queryFn: load, retry: false }),
  useAdminCommand: () => ({ mutateAsync: send }),
  logoutAdmin: vi.fn(),
}));
const id = "019a0170-0000-7000-8000-000000000001";
const overview = {
  members: [
    { userId: id, email: "a***@example.com", role: "editor" },
    {
      userId: "019a0170-0000-7000-8000-000000000002",
      email: "s***@example.com",
      role: "super_admin",
    },
  ],
  invitations: [
    { id, email: "i***@example.com", role: "editor", expiresAt: "2027-01-01T00:00:00.000Z" },
  ],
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
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AdminAccounts />
    </QueryClientProvider>,
  );
}
afterEach(() => {
  cleanup();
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

it("슈퍼 관리자를 보호하고 회수 확인 전에 변경을 보내지 않는다", async () => {
  show();
  const row = (await screen.findByText("보호됨")).closest("tr")!;
  expect(within(row).queryByRole("button")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "회수" }));
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByText(/a\*\*\*@example.com/)).toBeTruthy();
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

it("재발송은 마스킹된 이메일 대신 초대 ID로 요청한다", async () => {
  show();
  send.mockResolvedValueOnce({ targetId: id, delivery: "failed" });
  fireEvent.mouseDown(await screen.findByRole("tab", { name: /초대 대기/ }), { button: 0 });
  fireEvent.click(screen.getByRole("button", { name: "재발송" }));
  fireEvent.click(screen.getByRole("button", { name: "초대 재발송" }));
  await waitFor(() => expect(send).toHaveBeenCalledWith({ action: "resend", invitationId: id }));
  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("재발송해 주세요")),
  );
  expect(toast.success).not.toHaveBeenCalled();
});

it("조회가 거절되면 관리 동작을 표시하지 않는다", async () => {
  load.mockRejectedValueOnce(new ApiError(403, { code: "FORBIDDEN", message: "거절" }));
  show();
  expect((await screen.findByRole("alert")).textContent).toContain("슈퍼 관리자");
  expect(screen.queryByRole("tablist")).toBeNull();
});
