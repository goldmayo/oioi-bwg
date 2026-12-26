import { afterEach, expect, it, vi } from "vitest";

import { reserveConsoleMfaAttempt } from "@/server/auth/console-mfa-limiter";

import { GET, POST as change } from "../accounts/route";

import { POST } from "./route";

const { config, manage } = vi.hoisted(() => ({ config: vi.fn(), manage: vi.fn() }));
const recordAuthLimit = vi.hoisted(() => vi.fn());
vi.mock("@oioi-bwg/server/services/console-access-audit", () => ({ recordAuthLimit }));
vi.mock("@/server/auth/admin-access", () => ({
  adminAccessConfig: config,
  adminInvitationDelivery: () => ({ channel: "mail", deliver: vi.fn() }),
}));
vi.mock("@oioi-bwg/server/services/console-admin-management", () => ({
  manageConsoleAdmins: manage,
}));
vi.mock("@oioi-bwg/server/services/console-login-service", () => ({
  consoleCookieNames: () => ({ session: "session", challenge: "pending" }),
}));
vi.mock("@oioi-bwg/server/services/console-admin-enrollment", () => ({}));
const { begin, finish } = vi.hoisted(() => ({ begin: vi.fn(), finish: vi.fn() }));
vi.mock("@oioi-bwg/server/services/console-admin-recovery", () => ({
  beginAdminRecovery: begin,
  completeAdminRecovery: finish,
}));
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

const organizationId = "019a0170-0000-7000-8000-000000000001";
const token = organizationId + "." + "a".repeat(43);
const email = "login@example.test";
it.each([
  ["login", email, { action: "login", email, password: "current" }],
  ["mfa", "challenge", { action: "verify", otp: "123456" }],
  ["enrollment", token, { action: "enroll", token }],
  ["recovery", token, { action: "recover", token, password: "current" }],
] as const)(
  "%s 제한만 조직·종류로 남기고 429와 재시도 시간을 유지한다",
  async (kind, key, body) => {
    vi.stubEnv("CONSOLE_ORIGIN", baseURL);
    config.mockReturnValue({ baseURL, organizationId });
    const input = request(body, baseURL, "pending=challenge");
    const refunds = await Promise.all(
      Array.from({ length: 5 }, () =>
        reserveConsoleMfaAttempt(key, input.headers, organizationId, kind),
      ),
    );
    try {
      const response = await POST(input);
      expect(response.status).toBe(429);
      expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(0);
      expect(response.headers.get("set-cookie")).toBeNull();
      expect(recordAuthLimit.mock.calls).toEqual([[organizationId, kind]]);
    } finally {
      for (const refund of refunds) await refund();
    }
  },
);

it("복구 승인 발급은 HTTP에서 거부하고, 복구를 마쳐도 세션을 주지 않는다", async () => {
  vi.stubEnv("CONSOLE_ORIGIN", baseURL);
  config.mockReturnValue({ baseURL });
  const setup = { secret: "A".repeat(32), signature: "b".repeat(43) };
  const issued = { ...setup, expiresAt: new Date(Date.now() + 600000).toISOString() };
  begin.mockResolvedValue(issued);
  expect((await POST(request({ action: "issueRecovery", token }))).status).toBe(400);
  const response = await POST(request({ action: "recover", token, password: "current" }));
  expect(await response.json()).toEqual(issued);
  expect(response.headers.get("cache-control")).toContain("no-store");
  const body = { action: "replaceMfa", token, ...setup, otp: "123456" };
  const result = await POST(request(body));
  expect(finish).toHaveBeenCalledWith({ baseURL }, token, body);
  expect(result.status).toBe(204);
  expect(result.headers.get("set-cookie")).toBeNull();
  expect(recordAuthLimit).not.toHaveBeenCalled();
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
  expect(recordAuthLimit).not.toHaveBeenCalled();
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

it("관리 목록은 허용한 조회 출처만 서비스에 전달한다", async () => {
  vi.stubEnv("CONSOLE_ORIGIN", baseURL);
  config.mockReturnValue({ baseURL });
  const invalid = request();
  invalid.headers.set("X-Console-Query-Source", "private-input");
  expect((await GET(invalid)).status).toBe(400);
  expect(manage).not.toHaveBeenCalled();
  const automatic = request();
  automatic.headers.set("X-Console-Query-Source", "automatic");
  manage.mockResolvedValue({ roles: [], members: [], invitations: [] });
  expect((await GET(automatic)).status).toBe(200);
  expect(manage).toHaveBeenCalledWith(
    { baseURL },
    "session=value",
    { action: "list", source: "automatic" },
    expect.anything(),
  );
});

it("계정 관리 API는 역할의 리소스별 권한을 생성·조회·수정에서 그대로 사용한다", async () => {
  vi.stubEnv("CONSOLE_ORIGIN", baseURL);
  config.mockReturnValue({ baseURL });
  const id = "019a0170-0000-7000-8000-000000000001";
  const permission = { HomeCarousel: ["read", "upload"], WaveformSource: ["read", "register"] };
  const role = "media";
  const overview = { roles: [{ id, role, permission }], invitations: [], members: [] };
  manage.mockResolvedValueOnce(overview).mockResolvedValue({ targetId: id });
  const response = await GET(request());
  expect(manage).toHaveBeenCalledWith(
    { baseURL },
    "session=value",
    { action: "list", source: "direct" },
    expect.anything(),
  );
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(await response.json()).toEqual(overview);
  for (const action of ["createRole", "updateRole"]) {
    const command = { action, role, permission };
    expect((await change(request(command))).status).toBe(200);
    expect(manage).toHaveBeenLastCalledWith({ baseURL }, "session=value", command, {
      channel: "mail",
      deliver: expect.any(Function),
    });
  }
});

it("허용된 권한에 잘못된 권한을 섞으면 역할 변경 전체를 서비스 호출 전에 거부한다", async () => {
  vi.stubEnv("CONSOLE_ORIGIN", baseURL);
  config.mockReturnValue({ baseURL });
  for (const permission of [
    { HomeCarousel: ["read", "publish"] },
    { HomeCarousel: ["update"], WaveformSource: ["read", "register"] },
    { HomeCarousel: ["read"], WaveformSource: ["read", "read"] },
    { HomeCarousel: ["read"], WaveformSource: ["register"] },
    { HomeCarousel: ["read"], Song: ["read"] },
  ]) {
    const body = { action: "updateRole", role: "media", permission };
    expect((await change(request(body))).status).toBe(400);
  }
  expect(manage).not.toHaveBeenCalled();
});
