// @vitest-environment node

import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { PUSH_INSTALLATION_COOKIE } from "@/server/notifications/push-cookie";

import { DELETE, PUT } from "./route";

const mocks = vi.hoisted(() => ({
  authorization: vi.fn(),
  store: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
  bind: vi.fn(),
  unbind: vi.fn(),
}));
vi.mock("next/headers", () => ({ cookies: async () => mocks.store }));
vi.mock("@/server/auth/request-context", () => ({ getRequestAuthorization: mocks.authorization }));
vi.mock("@/server/observability/server-error-reporter", () => ({ reportServerError: vi.fn() }));
vi.mock("@/server/observability/auth-rejection-logger", () => ({ logAuthRejection: vi.fn() }));
vi.mock("@oioi-bwg/server/services/push-installation-service", () => ({
  registerPushInstallation: mocks.bind,
  unregisterPushInstallation: mocks.unbind,
}));

const origin = "http://127.0.0.1:3001";
const path = origin + "/api/admin/push-installations";
const id = "019a0170-0000-7000-8000-000000000001";
const context = { user: { id: "actor" }, ability: { can: () => true } };
const remove = (source = origin) =>
  DELETE(new Request(path, { method: "DELETE", headers: { Origin: source } }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("CONSOLE_ORIGIN", origin);
  vi.stubEnv("CONSOLE_PUSH_ENABLED", "true");
  mocks.authorization.mockResolvedValue({
    context,
    mfaVersion: 1,
    expiresAt: "2027-01-01T00:00:00.000Z",
  });
  mocks.store.get.mockReturnValue({ value: id });
});
afterEach(() => {
  vi.unstubAllEnvs();
});

it("등록한 HttpOnly 쿠키로 현재 계정의 설치만 해제한다", async () => {
  mocks.bind.mockResolvedValue({ id });
  const response = await PUT(
    new Request(path, {
      method: "PUT",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ fid: "fixture-installation" }),
    }),
  );
  expect(response.status).toBe(200);
  expect(mocks.store.set).toHaveBeenCalledWith(
    PUSH_INSTALLATION_COOKIE,
    id,
    expect.objectContaining({ httpOnly: true }),
  );
  expect((await remove()).status).toBe(204);
  expect(mocks.store.get).toHaveBeenCalledWith(PUSH_INSTALLATION_COOKIE);
  expect(mocks.unbind).toHaveBeenCalledExactlyOnceWith(context, id);
  expect(mocks.store.delete).toHaveBeenCalledExactlyOnceWith(PUSH_INSTALLATION_COOKIE);
});

it("잘못된 Origin·미인증·권한 부족이면 쿠키가 없어도 거절한다", async () => {
  mocks.store.get.mockReturnValue(undefined);
  expect((await remove("https://other.invalid")).status).toBe(403);
  mocks.authorization.mockResolvedValueOnce({ context: { user: null } });
  expect((await remove()).status).toBe(401);
  mocks.authorization.mockResolvedValueOnce({
    context: { ...context, ability: { can: () => false } },
  });
  expect((await remove()).status).toBe(403);
  expect(mocks.store.get).not.toHaveBeenCalled();
  expect(mocks.unbind).not.toHaveBeenCalled();
});

it("쿠키가 없거나 유효하지 않으면 DB 호출 없이 종료한다", async () => {
  mocks.store.get.mockReturnValueOnce(undefined).mockReturnValueOnce({ value: "invalid" });
  expect((await remove()).status).toBe(204);
  expect((await remove()).status).toBe(204);
  expect(mocks.unbind).not.toHaveBeenCalled();
  expect(mocks.store.delete).toHaveBeenCalledExactlyOnceWith(PUSH_INSTALLATION_COOKIE);
});

it("해제 실패 시 재시도용 쿠키를 보존한다", async () => {
  mocks.unbind.mockRejectedValueOnce(new Error("failed"));
  expect((await remove()).status).toBe(500);
  expect(mocks.store.delete).not.toHaveBeenCalled();
});
