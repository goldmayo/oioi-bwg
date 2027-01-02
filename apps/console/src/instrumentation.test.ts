// @vitest-environment node

import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { register } from "./instrumentation";

const mocks = vi.hoisted(() => ({
  start:
    vi.fn<
      (
        send: unknown,
        report: (code: string) => void,
        organizationId: string | null,
      ) => Promise<void>
    >(),
  stop: vi.fn<() => Promise<void>>(),
  sender: vi.fn(),
  report: vi.fn(),
}));
vi.mock("@oioi-bwg/server/jobs/push", () => ({
  startPushWorker: mocks.start,
  stopPushWorker: mocks.stop,
}));
vi.mock("@/server/notifications/fcm", () => ({ createFcmSender: mocks.sender }));
vi.mock("@/server/observability/server-error-reporter", () => ({
  reportServerError: mocks.report,
}));

const runtime = globalThis as typeof globalThis & { __oioiPushRegistration?: Promise<void> };
const signals = ["SIGINT", "SIGTERM"] as const;
const existing = new Set(signals.flatMap((signal) => process.listeners(signal)));
function addedListeners(signal: (typeof signals)[number]) {
  return process.listeners(signal).filter((handler) => !existing.has(handler));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NEXT_PUBLIC_APP_ENV", "local");
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  vi.stubEnv("NEXT_PHASE", undefined);
  vi.stubEnv("OIOI_EPHEMERAL_BUILD", undefined);
  vi.stubEnv("CONSOLE_PUSH_ENABLED", "true");
  mocks.start.mockResolvedValue(undefined);
  mocks.stop.mockResolvedValue(undefined);
});
afterEach(() => {
  for (const signal of signals) {
    for (const listener of addedListeners(signal)) process.off(signal, listener);
  }
  delete runtime.__oioiPushRegistration;
  vi.unstubAllEnvs();
});

test.each([
  ["NEXT_RUNTIME", "edge"],
  ["NEXT_PHASE", PHASE_PRODUCTION_BUILD],
  ["OIOI_EPHEMERAL_BUILD", "true"],
  ["CONSOLE_PUSH_ENABLED", "false"],
  ["CONSOLE_PUSH_ENABLED", undefined],
  ["CONSOLE_AUTH_MODE", "disabled"],
] as const)("%s=%s에서는 발송기와 워커를 준비하지 않는다", async (key, value) => {
  vi.stubEnv(key, value);
  await register();
  expect(mocks.sender).not.toHaveBeenCalled();
  expect(mocks.start).not.toHaveBeenCalled();
  expect(signals.flatMap(addedListeners)).toEqual([]);
});

test("전환된 인증에서는 지정 조직을 워커에 전달한다", async () => {
  const organizationId = "019a0170-0000-7000-8000-000000000003";
  vi.stubEnv("CONSOLE_LOCAL_BETTER_AUTH_ORGANIZATION_ID", organizationId);
  vi.stubEnv("CONSOLE_LOCAL_BETTER_AUTH_SECRET", "a".repeat(36));
  await register();
  expect(mocks.start.mock.calls[0]?.[2]).toBe(organizationId);
});

test.each(signals)(
  "중복 시작에도 워커는 하나이며 %s에서 두 신호의 구독을 해제한다",
  async (signal) => {
    const send = vi.fn();
    mocks.sender.mockReturnValue(send);
    await Promise.all([register(), register()]);
    expect(mocks.sender).toHaveBeenCalledOnce();
    expect(mocks.start).toHaveBeenCalledExactlyOnceWith(send, expect.any(Function), null);
    expect(addedListeners(signal)).toHaveLength(1);
    // 실제 프로세스에 신호를 보내지 않고 이 테스트에서 추가한 리스너만 호출한다.
    addedListeners(signal)[0]!(signal);
    expect(mocks.stop).toHaveBeenCalledOnce();
    expect(signals.flatMap(addedListeners)).toEqual([]);
  },
);

test("초기화 실패 시 원본 오류를 버리고 다음 시작을 허용한다", async () => {
  mocks.start.mockRejectedValueOnce(new Error("private database url"));
  await expect(register()).rejects.toThrow("Console push worker startup failed");
  expect(signals.flatMap(addedListeners)).toEqual([]);
  expect(mocks.report).toHaveBeenCalledWith(new Error("Console push queue error"), {
    event: "notification.queue_error",
    source: "notification-queue",
  });
  await register();
  expect(mocks.start).toHaveBeenCalledTimes(2);
});

test("큐와 발송 오류를 구분하고 원문을 관측 도구로 전달하지 않는다", async () => {
  await register();
  const report = mocks.start.mock.calls[0]![1];
  report("QUEUE");
  report("private@example.test");
  expect(mocks.report.mock.calls).toEqual([
    [
      new Error("Console push queue error"),
      { event: "notification.queue_error", source: "notification-queue" },
    ],
    [
      new Error("Console push delivery failed"),
      { event: "notification.dispatch_failed", source: "notification-worker" },
    ],
  ]);
});
