// @vitest-environment node

import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { getPushConfig, getPushCredentials } from "./config";
import { createFcmSender } from "./fcm";

const mocks = vi.hoisted(() => ({ token: vi.fn() }));
const beginSubmission = vi.fn<() => Promise<boolean>>();
const fetcher = vi.fn<typeof fetch>();
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
vi.mock("google-auth-library", () => ({
  GoogleAuth: class {
    getAccessToken = mocks.token;
  },
}));
const target = {
  fid: "c1234567890123456789012",
  notificationId: "019a1234-5678-7000-8000-000000000001",
  installationId: "019a1234-5678-7000-8000-000000000002",
  bindingVersion: 1,
  expiresAt: "2099-01-01T00:00:00Z",
};
beforeEach(() => {
  beginSubmission.mockReset().mockResolvedValue(true);
  fetcher.mockReset();
  vi.stubGlobal("fetch", fetcher);
  vi.stubEnv("CONSOLE_PUSH_ENABLED", "true");
  vi.stubEnv("CONSOLE_ORIGIN", "https://console.example.test");
  vi.stubEnv("FIREBASE_PROJECT_ID", "test-project");
  vi.stubEnv("FIREBASE_API_KEY", "test-public-key");
  vi.stubEnv("FIREBASE_APP_ID", "test-app");
  vi.stubEnv("FIREBASE_MESSAGING_SENDER_ID", "123456");
  vi.stubEnv("FIREBASE_VAPID_PUBLIC_KEY", "B".repeat(87));
  vi.stubEnv(
    "FIREBASE_SERVICE_ACCOUNT_JSON",
    JSON.stringify({
      project_id: "test-project",
      client_email: "push@example.test",
      private_key: "unit-secret",
    }),
  );
  mocks.token.mockReset().mockResolvedValue("unit-oauth-secret");
});
test("일반 안내와 알림 ID만 보내고 TTL·동일 Origin 이동·중복 tag를 지정한다", async () => {
  fetcher.mockResolvedValue(new Response('{"name":"accepted"}', { status: 200 }));
  await createFcmSender()(target, beginSubmission);
  expect(mocks.token).toHaveBeenCalledBefore(beginSubmission);
  expect(beginSubmission).toHaveBeenCalledBefore(fetcher);
  expect(fetcher).toHaveBeenCalledTimes(1);
  const [url, options] = fetcher.mock.calls[0]!;
  expect(url).toBe("https://fcm.googleapis.com/v1/projects/test-project/messages:send");
  expect(options?.redirect).toBe("error");
  const payload = JSON.parse(options?.body as string);
  expect(payload.message.fid).toBe(target.fid);
  expect(payload.message.data).toEqual({ notificationId: target.notificationId });
  expect(payload.message.webpush.headers.TTL).toBe("86400");
  expect(payload.message.webpush.notification.tag).toBe(target.notificationId);
  expect(payload.message.webpush.fcm_options.link).toBe(
    `https://console.example.test/admin/notifications?notificationId=${target.notificationId}`,
  );
  expect(options?.body).not.toContain("unit-secret");
});
test("인증 실패와 기한 만료는 제출을 시작하지 않는다", async () => {
  const send = createFcmSender();
  mocks.token.mockRejectedValueOnce(new Error("unit-oauth-secret"));
  await expect(send(target, beginSubmission)).rejects.toMatchObject({ code: "AUTHENTICATION" });
  await expect(
    send({ ...target, expiresAt: new Date(0).toISOString() }, beginSubmission),
  ).rejects.toMatchObject({ code: "EXPIRED" });
  expect(beginSubmission).not.toHaveBeenCalled();
  expect(fetcher).not.toHaveBeenCalled();
});
test("제출이 거절되거나 제출 시작 기록에 실패하면 FCM을 호출하지 않는다", async () => {
  const send = createFcmSender();
  const failure = new Error("submission write failed");
  beginSubmission.mockResolvedValueOnce(false).mockRejectedValueOnce(failure);
  await expect(send(target, beginSubmission)).resolves.toBeUndefined();
  await expect(send(target, beginSubmission)).rejects.toBe(failure);
  expect(fetcher).not.toHaveBeenCalled();
});
test("토큰 취득 전이나 취득 도중 워커가 중단되면 제출을 시작하지 않는다", async () => {
  const send = createFcmSender();
  const controller = new AbortController();
  await expect(send(target, beginSubmission, AbortSignal.abort())).rejects.toThrow(
    "Push worker stopped",
  );
  expect(mocks.token).not.toHaveBeenCalled();
  mocks.token.mockImplementationOnce(async () => {
    controller.abort(new Error("private reason"));
    return "unit-oauth-secret";
  });
  await expect(send(target, beginSubmission, controller.signal)).rejects.toThrow(
    "Push worker stopped",
  );
  expect(beginSubmission).not.toHaveBeenCalled();
  expect(fetcher).not.toHaveBeenCalled();
});
test("제출 시작 기록 중 워커가 중단되면 결과 불명을 유지하고 FCM을 호출하지 않는다", async () => {
  const controller = new AbortController();
  beginSubmission.mockImplementationOnce(async () => {
    controller.abort();
    return true;
  });
  await expect(createFcmSender()(target, beginSubmission, controller.signal)).rejects.toMatchObject(
    {
      code: "OUTCOME_UNKNOWN",
    },
  );
  expect(fetcher).not.toHaveBeenCalled();
});
test("전송 중 워커가 중단되면 HTTP 요청을 취소하고 결과 불명만 반환한다", async () => {
  const controller = new AbortController();
  fetcher.mockImplementationOnce(async (_, init) => {
    controller.abort(new Error("private reason"));
    init?.signal?.throwIfAborted();
    return new Response(null, { status: 200 });
  });
  await expect(createFcmSender()(target, beginSubmission, controller.signal)).rejects.toMatchObject(
    {
      code: "OUTCOME_UNKNOWN",
      message: "OUTCOME_UNKNOWN",
    },
  );
  expect(fetcher).toHaveBeenCalledTimes(1);
});
test("제출 시작 기록 중 기한이 지나면 남은 TTL을 다시 확인하고 발송을 중단한다", async () => {
  vi.useFakeTimers();
  const expiresAt = new Date(Date.now() + 2_000);
  beginSubmission.mockImplementationOnce(async () => {
    vi.setSystemTime(expiresAt);
    return true;
  });
  await expect(
    createFcmSender()({ ...target, expiresAt: expiresAt.toISOString() }, beginSubmission),
  ).rejects.toMatchObject({ code: "EXPIRED" });
  expect(beginSubmission).toHaveBeenCalledTimes(1);
  expect(fetcher).not.toHaveBeenCalled();
});
test("접수 후 응답 본문 정리만 실패해도 접수로 유지한다", async () => {
  const response = new Response("accepted");
  const cancel = vi.spyOn(response.body!, "cancel").mockRejectedValue(new Error("cleanup"));
  fetcher.mockResolvedValue(response);
  await expect(createFcmSender()(target, beginSubmission)).resolves.toBeUndefined();
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(fetcher).toHaveBeenCalledTimes(1);
});
test("응답 유실은 원문과 인증 정보를 남기지 않고 결과 불명으로 전달한다", async () => {
  fetcher.mockRejectedValue(new Error("unit-oauth-secret"));
  await expect(createFcmSender()(target, beginSubmission)).rejects.toMatchObject({
    code: "OUTCOME_UNKNOWN",
    message: "OUTCOME_UNKNOWN",
  });
  expect(fetcher).toHaveBeenCalledTimes(1);
});
test.each([
  [400, "INVALID_MESSAGE"],
  [401, "AUTHENTICATION"],
  [403, "AUTHENTICATION"],
  [404, "UNREGISTERED"],
  [408, "OUTCOME_UNKNOWN"],
  [429, "QUOTA"],
  [500, "UNAVAILABLE"],
  [502, "OUTCOME_UNKNOWN"],
  [503, "UNAVAILABLE"],
  [504, "OUTCOME_UNKNOWN"],
] as const)("FCM %i 응답을 %s로 구분한다", async (status, code) => {
  const body = { error: { details: [{ errorCode: "UNREGISTERED" }] } };
  fetcher.mockResolvedValue(Response.json(body, { status }));
  await expect(createFcmSender()(target, beginSubmission)).rejects.toMatchObject({ code });
  expect(fetcher).toHaveBeenCalledTimes(1);
});
test("구체적 등록 해제 근거가 없는 404는 기기 무효로 판단하지 않는다", async () => {
  fetcher.mockResolvedValue(new Response("invalid", { status: 404 }));
  await expect(createFcmSender()(target, beginSubmission)).rejects.toMatchObject({
    code: "INVALID_MESSAGE",
  });
});
test.each([
  [429, "5", 60_000],
  [429, "120", 120_000],
  [429, "invalid", 60_000],
  [503, "Thu, 01 Jan 2026 00:02:00 GMT", 120_000],
  [503, "1.5", 0],
  [503, "9".repeat(400), 86_400_000],
] as const)(
  "FCM %i Retry-After는 기한 내 안전한 지연으로 제한한다 (%#)",
  async (status, header, retryAfterMs) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    fetcher.mockResolvedValue(new Response(null, { status, headers: { "retry-after": header } }));
    await expect(createFcmSender()(target, beginSubmission)).rejects.toMatchObject({
      retryAfterMs,
    });
  },
);
test("비활성·잘못된 설정·다른 프로젝트 credential은 비밀을 노출하지 않는다", () => {
  vi.stubEnv("CONSOLE_PUSH_ENABLED", "false");
  expect(getPushConfig()).toBeNull();
  expect(() => getPushCredentials("another-project")).toThrow("Invalid Console push credentials");
  vi.stubEnv("FIREBASE_SERVICE_ACCOUNT_JSON", "unit-secret-invalid-json");
  expect(() => getPushCredentials("test-project")).toThrow("Invalid Console push credentials");
});
