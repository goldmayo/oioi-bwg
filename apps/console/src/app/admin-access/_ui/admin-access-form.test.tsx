import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { ApiError } from "@/shared/api/http-errors";

import { AdminAccessForm } from "./admin-access-form";

const { beginAdminLogin, finishAdminLogin, replace, announceSessionChange } = vi.hoisted(() => ({
  beginAdminLogin: vi.fn(),
  finishAdminLogin: vi.fn(),
  replace: vi.fn(),
  announceSessionChange: vi.fn(),
}));
vi.mock("@/entities/console-admin", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/entities/console-admin")>()),
  beginAdminLogin,
  finishAdminLogin,
  announceSessionChange,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));

afterEach(() => {
  vi.resetAllMocks();
});

function startLogin(operator = false) {
  render(<AdminAccessForm operator={operator} />);
  const email = "test@example.com";
  const password = "fixture-password";
  fireEvent.change(screen.getByLabelText("이메일"), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("비밀번호"), { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  return { email, password };
}

it("비밀번호 확인 후 인증 코드만 제출하고 인증에 성공해야 계정 화면으로 이동한다", async () => {
  const { email, password } = startLogin();
  const otp = await screen.findByLabelText<HTMLInputElement>("인증 코드");
  expect(beginAdminLogin).toHaveBeenCalledWith({ email, password });
  expect(screen.queryByLabelText("비밀번호")).toBeNull();
  expect(replace).not.toHaveBeenCalled();

  finishAdminLogin.mockRejectedValueOnce(
    new ApiError(401, { code: "UNAUTHENTICATED", message: "sensitive" }),
  );
  fireEvent.change(otp, { target: { value: "123456" } });
  fireEvent.click(screen.getByRole("button", { name: "로그인" }));
  expect((await screen.findByRole("alert")).textContent).not.toContain("sensitive");
  expect(otp.value).toBe("");
  expect(replace).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("인증 코드"), { target: { value: "012345" } });
  fireEvent.click(screen.getByRole("button", { name: "로그인" }));
  await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
  expect(finishAdminLogin).toHaveBeenLastCalledWith("012345");
});

it.each([
  [new ApiError(429, { code: "OTP_RATE_LIMITED", message: "private" }, 17), "17초 후"],
  [new ApiError(429, { code: "OTP_RATE_LIMITED", message: "private" }), "잠시 후"],
  [new Error("private"), "연결 상태"],
  [new ApiError(401, { code: "UNAUTHENTICATED", message: "private" }), "이메일과 비밀번호"],
] as const)("첫 단계 실패 시 비밀번호를 비우고 %s에 맞춰 안내한다", async (error, message) => {
  beginAdminLogin.mockRejectedValueOnce(error);
  const { email } = startLogin();
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain(message);
  expect(alert.textContent).not.toContain("private");
  expect(screen.getByLabelText<HTMLInputElement>("이메일").value).toBe(email);
  expect(screen.getByLabelText<HTMLInputElement>("비밀번호").value).toBe("");
  expect(beginAdminLogin).toHaveBeenCalledOnce();
  expect(finishAdminLogin).not.toHaveBeenCalled();
});

it.each([false, true])(
  "인증 결과를 모르면 재전송 없이 세션 확인으로 안내한다 (Operator %s)",
  async (operator) => {
    finishAdminLogin.mockRejectedValueOnce(new Error("private"));
    startLogin(operator);
    fireEvent.change(await screen.findByLabelText("인증 코드"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "로그인" }));
    const link = await screen.findByRole("link", { name: "로그인 상태 확인" });
    expect(link.getAttribute("href")).toBe(
      operator ? "/admin-login?next=operator" : "/admin-login",
    );
    expect(screen.queryByLabelText("인증 코드")).toBeNull();
    expect(screen.getByRole("alert").textContent).not.toContain("private");
    expect(announceSessionChange).toHaveBeenCalledOnce();
    expect(finishAdminLogin).toHaveBeenCalledOnce();
    expect(replace).not.toHaveBeenCalled();
  },
);
