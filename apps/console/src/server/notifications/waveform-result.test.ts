// @vitest-environment node

import { afterEach, beforeEach, expect, it, vi } from "vitest";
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
afterEach(() => vi.unstubAllEnvs());
it("저장 실패를 성공 응답으로 바꾸지 않는다", async () => {
  mock.complete.mockRejectedValueOnce(new Error("rollback"));
  await expect(acceptWaveformResult(input)).rejects.toThrow("rollback");
  expect(mock.complete).toHaveBeenCalledExactlyOnceWith(input, null);
});
it("인증 중단 중에는 기존 인증으로 대체하지 않고 작업만 완료한다", async () => {
  vi.stubEnv("CONSOLE_AUTH_MODE", "disabled");
  await acceptWaveformResult(input);
  expect(mock.complete).toHaveBeenCalledExactlyOnceWith(input, undefined);
});
it("비동기 결과에는 서버가 지정한 조직만 전달한다", async () => {
  vi.stubEnv("NEXT_PUBLIC_APP_ENV", "local");
  vi.stubEnv("CONSOLE_LOCAL_BETTER_AUTH_ORGANIZATION_ID", input.jobId);
  vi.stubEnv("CONSOLE_LOCAL_BETTER_AUTH_SECRET", "a".repeat(36));
  await acceptWaveformResult(input);
  expect(mock.complete).toHaveBeenCalledExactlyOnceWith(input, input.jobId);
});
it("입력 계약 위반은 서비스에 전달하지 않는다", async () => {
  await expect(acceptWaveformResult({})).rejects.toThrow();
  expect(mock.complete).not.toHaveBeenCalled();
});
