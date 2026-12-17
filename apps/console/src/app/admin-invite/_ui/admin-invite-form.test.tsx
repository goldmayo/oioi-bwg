import { StrictMode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { AdminInviteForm } from "./admin-invite-form";

const { beginEnrollment, finishEnrollment, toDataURL } = vi.hoisted(() => ({
  beginEnrollment: vi.fn(),
  finishEnrollment: vi.fn(),
  toDataURL: vi.fn(),
}));
vi.mock("@/entities/console-admin", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/entities/console-admin")>()),
  beginEnrollment,
  finishEnrollment,
}));
vi.mock("qrcode", () => ({ default: { toDataURL } }));

const token = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa." + "b".repeat(43);
const setup = { secret: "A".repeat(32), signature: "c".repeat(43) };

afterEach(() => {
  history.replaceState(null, "", "/");
  vi.resetAllMocks();
});

function openInvite() {
  history.replaceState(null, "", "/admin-invite#token=" + token);
  beginEnrollment.mockResolvedValue(setup);
  render(
    <StrictMode>
      <AdminInviteForm />
    </StrictMode>,
  );
}

it("초대 링크는 즉시 숨기고 명시적 등록 후에만 요청하며 완료하면 비밀을 폐기한다", async () => {
  toDataURL.mockResolvedValue("data:image/png;base64,AAAA");
  openInvite();
  expect(location.hash).toBe("");
  expect(beginEnrollment).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "등록 시작" }));
  await screen.findByAltText("인증기 등록 QR 코드");
  expect(beginEnrollment).toHaveBeenCalledWith(token);
  expect(toDataURL.mock.calls[0][0]).toContain("secret=" + setup.secret);
  expect(screen.getByText(setup.secret)).toBeDefined();

  const password = "example-test-123!";
  fireEvent.change(screen.getByLabelText("비밀번호"), { target: { value: password } });
  fireEvent.change(screen.getByLabelText("비밀번호 확인"), { target: { value: "different" } });
  fireEvent.change(screen.getByLabelText("인증 코드"), { target: { value: "012345" } });
  fireEvent.click(screen.getByRole("button", { name: "등록 완료" }));
  await screen.findByText("비밀번호가 일치하지 않습니다.");
  expect(finishEnrollment).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("비밀번호 확인"), { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: "등록 완료" }));
  const link = await screen.findByRole("link", { name: "관리자 로그인" });
  expect(link.getAttribute("href")).toBe("/admin-access");
  expect(finishEnrollment).toHaveBeenCalledWith({ token, ...setup, password, otp: "012345" });
  expect(screen.getByRole("status").textContent).toContain("다음 코드");
  expect(screen.queryByText(setup.secret)).toBeNull();
  expect(screen.queryByLabelText("비밀번호")).toBeNull();
});

it("QR 생성이 실패하면 수동 키를 열고 페이지 이탈 시 폐기한다", async () => {
  toDataURL.mockRejectedValue(new Error("QR"));
  openInvite();
  fireEvent.click(screen.getByRole("button", { name: "등록 시작" }));
  const key = await screen.findByText(setup.secret);
  expect(key.closest("details")?.open).toBe(true);
  fireEvent(window, new Event("pagehide"));
  await waitFor(() => expect(screen.queryByText(setup.secret)).toBeNull());
  expect(screen.queryByRole("button", { name: "등록 시작" })).toBeNull();
});
