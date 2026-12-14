import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { AdminAccessForm } from "./admin-access-form";

const { beginAdminLogin, finishAdminLogin, replace } = vi.hoisted(() => ({
  beginAdminLogin: vi.fn(),
  finishAdminLogin: vi.fn(),
  replace: vi.fn(),
}));
vi.mock("@/entities/console-admin", () => ({ beginAdminLogin, finishAdminLogin }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));

afterEach(() => {
  vi.resetAllMocks();
});

it("비밀번호 확인 후 인증 코드만 제출하고 인증에 성공해야 계정 화면으로 이동한다", async () => {
  render(<AdminAccessForm />);
  const email = "test@example.com";
  const password = "fixture-password";
  fireEvent.change(screen.getByLabelText("이메일"), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("비밀번호"), { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  const otp = await screen.findByLabelText<HTMLInputElement>("인증 코드");
  expect(beginAdminLogin).toHaveBeenCalledWith({ email, password });
  expect(screen.queryByLabelText("비밀번호")).toBeNull();
  expect(replace).not.toHaveBeenCalled();

  finishAdminLogin.mockRejectedValueOnce(new Error("sensitive"));
  fireEvent.change(otp, { target: { value: "123456" } });
  fireEvent.click(screen.getByRole("button", { name: "로그인" }));
  expect((await screen.findByRole("alert")).textContent).not.toContain("sensitive");
  expect(otp.value).toBe("");
  expect(replace).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("인증 코드"), { target: { value: "012345" } });
  fireEvent.click(screen.getByRole("button", { name: "로그인" }));
  await waitFor(() => expect(replace).toHaveBeenCalledWith("/admin-accounts"));
  expect(finishAdminLogin).toHaveBeenLastCalledWith("012345");
});
