import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { ConsoleSessionBoundary } from "@/features/auth";

import { http } from "@/shared/api/http-client";

import { uploadAlbumImageAction } from "../_lib/upload-album-image-action";

import { AdminAlbumScreen } from "./AdminAlbumScreen";

vi.mock("@/features/auth/api/actions", () => ({ signIn: vi.fn(), signOut: vi.fn() }));
vi.mock("../_lib/upload-album-image-action", () => ({ uploadAlbumImageAction: vi.fn() }));
vi.mock("@/shared/ui/switch", () => ({ Switch: () => null }));

const initial = {
  accountId: "019a0170-0000-7000-8000-000000000001",
  rules: [{ action: "manage", subject: "all" }],
};

function show(linked: boolean) {
  const { container } = render(
    <ConsoleSessionBoundary initial={initial} linked={linked}>
      <AdminAlbumScreen />
    </ConsoleSessionBoundary>,
  );
  fireEvent.change(screen.getByLabelText("앨범 이름"), { target: { value: "작업 중" } });
  return () => {
    const file = new File(["fixture"], "album.webp", { type: "image/webp" });
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("업로드 중 인증이 만료되면 기존 로그인 화면에서 같은 계정 재확인 후 초안을 이어 쓴다", async () => {
  const get = vi
    .spyOn(http, "get")
    .mockResolvedValueOnce({ accountId: null, rules: [] })
    .mockResolvedValueOnce(initial);
  vi.mocked(uploadAlbumImageAction).mockResolvedValueOnce({
    success: false,
    code: "UNAUTHENTICATED",
    error: "업로드 실패",
  });
  const upload = show(false);
  upload();
  const check = await screen.findByRole("button", { name: "로그인 상태 확인" });
  expect(screen.getByLabelText("앨범 이름").matches(":disabled")).toBe(true);
  expect(get).toHaveBeenCalledOnce();
  fireEvent.click(check);
  await waitFor(() => expect(screen.getByLabelText("앨범 이름").matches(":disabled")).toBe(false));
  expect(screen.getByLabelText("앨범 이름")).toHaveProperty("value", "작업 중");
  expect(screen.queryByText("로그인 상태 확인")).toBeNull();
  expect(get).toHaveBeenCalledTimes(2);
});

it("업로드 권한 거절 전에 시작된 조회를 취소하고 권한을 잃은 폼을 폐기한다", async () => {
  const reload = vi.fn();
  vi.stubGlobal("location", { reload });
  const get = vi
    .spyOn(http, "get")
    .mockImplementationOnce(() => new Promise(() => {}))
    .mockResolvedValueOnce({ ...initial, rules: [] });
  vi.mocked(uploadAlbumImageAction).mockResolvedValueOnce({
    success: false,
    code: "FORBIDDEN",
    error: "업로드 실패",
  });
  const upload = show(true);
  fireEvent(window, new PageTransitionEvent("pageshow", { persisted: true }));
  const signal = get.mock.calls[0]![1]!.signal!;
  expect(signal.aborted).toBe(false);
  upload();
  await waitFor(() => expect(screen.queryByLabelText("앨범 이름")).toBeNull());
  expect(get).toHaveBeenCalledTimes(2);
  expect(signal.aborted).toBe(true);
  expect(reload).toHaveBeenCalledOnce();
});

it("업로드 파일 검증 오류는 권한 조회를 다시 시작하지 않는다", async () => {
  const get = vi.spyOn(http, "get");
  vi.mocked(uploadAlbumImageAction).mockResolvedValueOnce({
    success: false,
    code: "VALIDATION_ERROR",
    error: "파일 오류",
  });
  const upload = show(true);
  upload();
  await screen.findByText("파일 오류");
  expect(screen.queryByText(/자산 확인/)).toBeNull();
  expect(screen.getByRole("button", { name: "앨범 이미지 업로드" }).matches(":disabled")).toBe(
    false,
  );
  expect(get).not.toHaveBeenCalled();
  expect(screen.getByLabelText("앨범 이름").matches(":disabled")).toBe(false);
});
