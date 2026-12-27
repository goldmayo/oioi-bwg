// @vitest-environment node

import { beforeEach, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ complete: vi.fn() }));
vi.mock("@oioi-bwg/server/services/waveform-service", () => ({
  completeWaveformJob: mock.complete,
}));
import { acceptWaveformResult } from "./waveform-result";
const input = {
  jobId: "019a0170-0000-7000-8000-000000000001",
  attemptId: null,
  status: "FAILED",
  errorCode: "DLQ",
};
beforeEach(() => vi.clearAllMocks());
it("저장 실패를 성공 응답으로 바꾸지 않는다", async () => {
  mock.complete.mockRejectedValueOnce(new Error("rollback"));
  await expect(acceptWaveformResult(input)).rejects.toThrow("rollback");
  expect(mock.complete).toHaveBeenCalledExactlyOnceWith(input);
});
it("입력 계약 위반은 서비스에 전달하지 않는다", async () => {
  await expect(acceptWaveformResult({})).rejects.toThrow();
  expect(mock.complete).not.toHaveBeenCalled();
});
