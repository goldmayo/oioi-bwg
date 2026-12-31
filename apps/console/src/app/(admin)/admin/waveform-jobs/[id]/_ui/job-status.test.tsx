import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { http } from "@/shared/api/http-client";
import { ApiError, ClientTransportError } from "@/shared/api/http-errors";

import { WaveformJobStatus } from "./job-status";

vi.mock("../../../../_ui/notification-provider", () => ({
  useNotificationContext: () => ({ accountId: "admin" }),
}));

const job = {
  id: "019a0170-0000-7000-8000-000000000012",
  songId: "019a0170-0000-7000-8000-000000000003",
  videoId: "01234567890",
  status: "RUNNING",
  createdAt: "2026-12-01T01:00:00Z",
  finishedAt: null,
  errorCode: null,
  editorHref: null,
};
function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <WaveformJobStatus id={job.id} />
    </QueryClientProvider>,
  );
  return client;
}
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it.each([
  [
    new ApiError(404, { code: "WAVEFORM_JOB_NOT_FOUND", message: "private" }),
    "알림 내역으로",
    "/admin/notifications",
  ],
  [new ClientTransportError("HTTP_ERROR", "private", 403), "콘솔 첫 화면으로", "/"],
  [
    new ApiError(401, { code: "UNAUTHENTICATED", message: "private" }),
    "다시 로그인",
    "/admin-login",
  ],
] as const)(
  "조회 거절 후 이전 곡·시각을 지우고 다른 알림으로 재조회하지 않는다 (%s)",
  async (error, name, href) => {
    const read = vi.spyOn(http, "get").mockResolvedValueOnce(job).mockRejectedValueOnce(error);
    const client = show();
    await screen.findByText("곡 정보 보기");
    fireEvent.click(screen.getByRole("button", { name: "상태 새로고침" }));
    expect((await screen.findByRole("link", { name })).getAttribute("href")).toBe(href);
    expect(screen.queryByText("곡 정보 보기")).toBeNull();
    expect(screen.queryByText("요청 시각")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(document.body.textContent).not.toContain("private");
    await act(async () => {
      await client.invalidateQueries();
    });
    expect(read).toHaveBeenCalledTimes(2);
  },
);

it("일시적 조회 오류와 실제 작업 실패를 구분하고 상태만 다시 조회한다", async () => {
  const read = vi
    .spyOn(http, "get")
    .mockResolvedValueOnce(job)
    .mockRejectedValueOnce(new ApiError(503, { code: "INTERNAL_SERVER_ERROR", message: "private" }))
    .mockResolvedValueOnce({
      ...job,
      status: "FAILED",
      finishedAt: "2026-12-01T01:01:00Z",
      errorCode: "SOURCE_CHANGED",
    });
  show();
  fireEvent.click(await screen.findByRole("button", { name: "상태 새로고침" }));
  await screen.findByText("마지막으로 확인한 결과");
  expect(screen.queryByText("파형을 생성하지 못했습니다.")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "상태 다시 조회" }));
  await screen.findByText("작업 중 원본 영상이 변경되었습니다.");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(read.mock.calls.map(([url]) => url)).toEqual(
    Array(3).fill(`/api/admin/waveform-jobs/${job.id}`),
  );
});

it("응답 형식이 맞지 않으면 잘못된 값과 재조회 버튼을 숨긴다", async () => {
  vi.spyOn(http, "get").mockResolvedValueOnce({ status: "private" });
  show();
  await screen.findByRole("alert");
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.queryByText("곡 정보 보기")).toBeNull();
});
