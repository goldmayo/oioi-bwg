import { afterEach, expect, it, vi } from "vitest";

import { GET, POST as change } from "../accounts/route";

import { POST } from "./route";

const { config, manage } = vi.hoisted(() => ({ config: vi.fn(), manage: vi.fn() }));
vi.mock("@/server/auth/admin-access", () => ({
  adminAccessConfig: config,
  adminInvitationDelivery: () => vi.fn(),
}));
vi.mock("@oioi-bwg/server/services/console-admin-management", () => ({
  manageConsoleAdmins: manage,
}));
vi.mock("@oioi-bwg/server/services/console-login-service", () => ({
  consoleCookieNames: () => ({ session: "session", challenge: "pending" }),
}));
vi.mock("@oioi-bwg/server/services/console-admin-enrollment", () => ({}));
vi.mock("@/server/observability/auth-rejection-logger", () => ({ logAuthRejection: vi.fn() }));

const baseURL = "http://127.0.0.1:3001";
function request(body?: unknown, origin = baseURL, cookie = "session=value") {
  return new Request(baseURL, {
    method: body ? "POST" : "GET",
    headers: { "content-type": "application/json", host: new URL(baseURL).host, origin, cookie },
    body: JSON.stringify(body),
  });
}
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});

it("로컬 설정이 없는 환경에서는 등록·관리 API를 열지 않는다", async () => {
  for (const response of await Promise.all([
    GET(request()),
    change(request({})),
    POST(request({})),
  ])) {
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toContain("no-store");
  }
});
it("Origin이 다르거나 요청이 너무 크면 인증과 권한 변경 전에 차단한다", async () => {
  vi.stubEnv("CONSOLE_ORIGIN", baseURL);
  config.mockReturnValue({ baseURL });
  for (const route of [change, POST]) {
    expect((await route(request({}, "https://untrusted.invalid"))).status).toBe(403);
    expect((await route(request({ value: "x".repeat(4096) }))).status).toBe(413);
  }
  expect(manage).not.toHaveBeenCalled();
});
it("쿠키가 없거나 동일한 인증 쿠키가 중복되면 거부하고 예약 역할을 위임하지 않는다", async () => {
  vi.stubEnv("CONSOLE_ORIGIN", baseURL);
  config.mockReturnValue({ baseURL });
  expect((await GET(request(undefined, baseURL, ""))).status).toBe(401);
  expect(
    (await POST(request({ action: "verify", otp: "123456" }, baseURL, "pending=a; pending=b")))
      .status,
  ).toBe(401);
  expect(
    (
      await change(
        request({
          action: "createRole",
          role: "super_admin",
          permission: { HomeCarousel: ["read"] },
        }),
      )
    ).status,
  ).toBe(400);
  expect(manage).not.toHaveBeenCalled();
});
