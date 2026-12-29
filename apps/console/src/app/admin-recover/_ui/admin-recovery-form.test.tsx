import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { ApiError } from "@/shared/api/http-errors";

import { AdminRecoveryForm } from "./admin-recovery-form";

const { http, toDataURL } = vi.hoisted(() => ({
  http: { post: vi.fn(), postVoid: vi.fn() },
  toDataURL: vi.fn(),
}));
vi.mock("@/shared/api/http-client", () => ({ http }));
vi.mock("qrcode", () => ({ default: { toDataURL } }));

const token = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa." + "b".repeat(43);
const setup = {
  secret: "A".repeat(32),
  signature: "c".repeat(43),
  expiresAt: new Date(Date.now() + 600000).toISOString(),
};
const password = "existing-password";
const path = "/api/admin/access";

afterEach(() => {
  cleanup();
  history.replaceState(null, "", "/");
  vi.resetAllMocks();
});

function openRecovery(fragment = "token=" + token) {
  history.replaceState(null, "", "/admin-recover#" + fragment);
  render(
    <StrictMode>
      <AdminRecoveryForm />
    </StrictMode>,
  );
  expect(location.hash).toBe("");
}

function verifyPassword() {
  const field = screen.getByLabelText<HTMLInputElement>("현재 비밀번호");
  fireEvent.change(field, { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: "비밀번호 확인" }));
  return field;
}

it("비밀번호 확인 전에는 키를 숨기고 일회용 코드로 교체한 뒤 로그인 화면으로 안내한다", async () => {
  http.post.mockResolvedValue(setup);
  toDataURL.mockResolvedValue("data:image/png;base64,AAAA");
  openRecovery();
  expect(http.post).not.toHaveBeenCalled();
  expect(screen.queryByText(setup.secret)).toBeNull();
  verifyPassword();
  const otp = await screen.findByLabelText("인증 코드");
  expect(http.post).toHaveBeenCalledExactlyOnceWith(path, {
    json: { action: "recover", token, password },
    signal: expect.any(AbortSignal),
  });
  expect(screen.queryByLabelText("현재 비밀번호")).toBeNull();
  expect(screen.getByAltText("인증기 등록 QR 코드")).toBeDefined();
  await waitFor(() => expect(document.activeElement).toBe(otp));
  fireEvent.change(otp, { target: { value: "012345" } });
  fireEvent.click(screen.getByRole("button", { name: "새 인증기 등록" }));
  const link = await screen.findByRole("link", { name: "관리자 로그인" });
  expect(http.postVoid).toHaveBeenCalledExactlyOnceWith(path, {
    json: {
      action: "replaceMfa",
      token,
      secret: setup.secret,
      signature: setup.signature,
      otp: "012345",
    },
    signal: expect.any(AbortSignal),
  });
  expect(link.getAttribute("href")).toBe("/admin-access");
  expect(screen.getByRole("status").textContent).toContain("다음 코드");
  expect(screen.queryByText(setup.secret)).toBeNull();
});

it("잘못된 비밀번호와 입력한 코드는 즉시 비우고 QR 실패 시 수동 등록을 제공한다", async () => {
  http.post
    .mockRejectedValueOnce(new ApiError(403, { code: "FORBIDDEN", message: password }))
    .mockResolvedValueOnce(setup);
  http.postVoid.mockRejectedValue(new ApiError(403, { code: "FORBIDDEN", message: "private" }));
  toDataURL.mockRejectedValue(new Error("QR"));
  openRecovery();
  const field = verifyPassword();
  expect((await screen.findByRole("alert")).textContent).not.toContain(password);
  expect(field.value).toBe("");
  expect(toDataURL).not.toHaveBeenCalled();
  verifyPassword();
  const key = await screen.findByText(setup.secret);
  expect(key.closest("details")?.open).toBe(true);
  const otp = screen.getByLabelText<HTMLInputElement>("인증 코드");
  fireEvent.change(otp, { target: { value: "012345" } });
  fireEvent.click(screen.getByRole("button", { name: "새 인증기 등록" }));
  expect((await screen.findByRole("alert")).textContent).toContain("새 코드");
  expect(otp.value).toBe("");
  fireEvent(window, new Event("pagehide"));
  expect(screen.queryByText(setup.secret)).toBeNull();
});

it("링크가 바뀌면 이전 요청을 취소하고 늦게 도착한 등록 정보를 폐기한다", async () => {
  let resolve!: (value: typeof setup) => void;
  http.post.mockReturnValue(
    new Promise((done) => {
      resolve = done;
    }),
  );
  openRecovery();
  const field = verifyPassword();
  await waitFor(() => expect(http.post).toHaveBeenCalledOnce());
  expect(field.value).toBe("");
  const { signal } = http.post.mock.calls[0][1];
  history.replaceState(null, "", "/admin-recover#token=" + token.replace("a", "c"));
  fireEvent(window, new Event("hashchange"));
  expect(signal.aborted).toBe(true);
  await act(async () => {
    resolve(setup);
  });
  expect(toDataURL).not.toHaveBeenCalled();
  expect(screen.queryByText(setup.secret)).toBeNull();
  expect(screen.getByLabelText<HTMLInputElement>("현재 비밀번호").value).toBe("");
});

it("발급 기한이 끝나면 새 등록 키와 입력창을 지운다", async () => {
  http.post.mockResolvedValue({ ...setup, expiresAt: new Date(0).toISOString() });
  toDataURL.mockResolvedValue("data:image/png;base64,AAAA");
  openRecovery();
  verifyPassword();
  expect((await screen.findByRole("alert")).textContent).toContain("복구 시간이 지났습니다");
  expect(screen.queryByAltText("인증기 등록 QR 코드")).toBeNull();
  expect(screen.queryByText(setup.secret)).toBeNull();
  expect(screen.queryByLabelText("인증 코드")).toBeNull();
});

it("토큰이 중복된 링크는 입력창을 열지 않는다", () => {
  openRecovery("token=" + token + "&token=" + token);
  expect(screen.queryByLabelText("현재 비밀번호")).toBeNull();
  expect(http.post).not.toHaveBeenCalled();
});

it("복구 시작 응답이 유실되면 같은 링크로 등록 키를 다시 요청하지 않는다", async () => {
  http.post.mockRejectedValueOnce(new Error(password));
  openRecovery();
  verifyPassword();
  expect((await screen.findByRole("alert")).textContent).toContain("운영자와 복구 진행 상태");
  expect(screen.queryByLabelText("현재 비밀번호")).toBeNull();
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.queryByRole("link")).toBeNull();
  expect(http.post).toHaveBeenCalledOnce();
  expect(http.postVoid).not.toHaveBeenCalled();
});

it("교체 제한은 대기 시간을 알리고 응답 유실은 새 인증기 확인을 안내한다", async () => {
  http.post.mockResolvedValueOnce(setup);
  http.postVoid
    .mockRejectedValueOnce(new ApiError(429, { code: "OTP_RATE_LIMITED", message: "private" }, 16))
    .mockRejectedValueOnce(new Error("private"));
  toDataURL.mockResolvedValue("data:image/png;base64,AAAA");
  openRecovery();
  verifyPassword();
  const otp = await screen.findByLabelText<HTMLInputElement>("인증 코드");
  fireEvent.change(otp, { target: { value: "123456" } });
  fireEvent.click(screen.getByRole("button", { name: "새 인증기 등록" }));
  await screen.findByText(/16초 후/);
  expect(otp.value).toBe("");
  fireEvent.change(otp, { target: { value: "234567" } });
  fireEvent.click(screen.getByRole("button", { name: "새 인증기 등록" }));
  await screen.findByText(/운영자와 교체 여부/);
  expect(screen.getByRole("link", { name: "관리자 로그인" }).getAttribute("href")).toBe(
    "/admin-access",
  );
  expect(screen.queryByText(setup.secret)).toBeNull();
  expect(screen.queryByAltText("인증기 등록 QR 코드")).toBeNull();
  expect(screen.queryByLabelText("인증 코드")).toBeNull();
  expect(http.post).toHaveBeenCalledOnce();
  expect(http.postVoid).toHaveBeenCalledTimes(2);
});
