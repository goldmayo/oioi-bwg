// @vitest-environment node

import type { NextAuthConfig } from "next-auth";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { reportAuthError } from "@/server/observability/auth-error-reporter";
import { reportServerError } from "@/server/observability/server-error-reporter";

vi.mock("@/server/observability/server-error-reporter", () => ({ reportServerError: vi.fn() }));
const recordAuthLimit = vi.hoisted(() => vi.fn());
vi.mock("@oioi-bwg/server/services/console-access-audit", () => ({ recordAuthLimit }));
const recordAuthJsLogin = vi.hoisted(() => vi.fn());
vi.mock("@oioi-bwg/server/services/console-login-service", () => ({ recordAuthJsLogin }));

let authConfig: () => Promise<NextAuthConfig>;
vi.mock("next-auth", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  // Next runtime 전용 index 대신 동일한 실제 Auth.js 오류 클래스를 읽는다.
  const errors = await import(
    createRequire(require.resolve("next-auth")).resolve("@auth/core/errors")
  );
  return {
    ...errors,
    default: (getConfig: typeof authConfig) => {
      authConfig = getConfig;
      return { signIn: authSignIn, signOut: authSignOut, auth: vi.fn(), handlers: {} };
    },
  };
});
const authSignIn = vi.hoisted(() => vi.fn());
const authSignOut = vi.hoisted(() => vi.fn());
const getHeaders = vi.hoisted(() => vi.fn());
vi.mock("@/server/auth/authenticate-console", () => ({ authenticateConsole: vi.fn() }));
vi.mock("next/headers", () => ({ headers: getHeaders, cookies: async () => new Map() }));

let limiter: typeof import("./console-mfa-limiter");
beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
  Reflect.deleteProperty(globalThis, "__oioiConsoleMfaLimiter");
  vi.resetModules();
  vi.clearAllMocks();
  getHeaders.mockResolvedValue(new Headers({ Origin: "http://127.0.0.1:3001" }));
  limiter = await import("./console-mfa-limiter");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("인증 전환 시 기존 서버 액션 차단", () => {
  it.each(["better-auth", "disabled", "unknown"])(
    "%s 모드에서는 기존 로그인과 로그아웃 액션을 호출하지 않는다",
    async (mode) => {
      vi.stubEnv("CONSOLE_AUTH_MODE", mode);
      const { signIn, signOut } = await import("@/auth");
      await expect(signIn(new FormData())).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(signOut()).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(authSignIn).not.toHaveBeenCalled();
      expect(authSignOut).not.toHaveBeenCalled();
    },
  );
});

describe("Console MFA 예약", () => {
  const attempt = (identifier: string, headers = new Headers()) =>
    limiter.reserveConsoleMfaAttempt(identifier, headers, null, "login");
  const trusted = (ip: string) =>
    new Headers({
      host: "console.example.com",
      "x-forwarded-host": "console.example.com",
      "x-forwarded-proto": "https",
      "x-console-client-ip": ip,
    });
  it("검증된 IP 두 개는 독립적이며 IP가 바뀌어도 계정 제한은 유지한다", async () => {
    vi.stubEnv("CONSOLE_ORIGIN", "https://console.example.com");
    for (let i = 0; i < 20; i++) await attempt(`${i}@example.test`, trusted("203.0.113.1"));
    expect(recordAuthLimit).not.toHaveBeenCalled();
    await expect(attempt("new@example.test", trusted("203.0.113.1"))).rejects.toBeInstanceOf(
      limiter.ConsoleMfaRateLimited,
    );
    for (let i = 0; i < 5; i++) await attempt("shared@example.test", trusted("203.0.113.2"));
    await expect(attempt("shared@example.test", trusted("203.0.113.3"))).rejects.toBeInstanceOf(
      limiter.ConsoleMfaRateLimited,
    );
    expect(recordAuthLimit.mock.calls).toEqual([
      [null, "login"],
      [null, "login"],
    ]);
  });
  it("IPv6 표현과 IPv4 mapped 주소를 정규화하고 임의 헤더는 사용하지 않는다", () => {
    vi.stubEnv("CONSOLE_ORIGIN", "https://console.example.com");
    expect(limiter.getConsoleClientIp(trusted("2001:0db8:0:0::1"))).toBe("2001:db8::1");
    expect(limiter.getConsoleClientIp(trusted("::ffff:203.0.113.1"))).toBe("203.0.113.1");
    for (const value of ["", "not-ip", "203.0.113.1, 203.0.113.2", "[::1]", "fe80::1%eth0"])
      expect(limiter.getConsoleClientIp(trusted(value))).toBe("unknown");
    expect(
      limiter.getConsoleClientIp(
        new Headers({
          "x-forwarded-for": "203.0.113.1",
          "cf-connecting-ip": "203.0.113.2",
          "x-real-ip": "203.0.113.3",
        }),
      ),
    ).toBe("unknown");
    vi.stubEnv("CONSOLE_ORIGIN", "http://127.0.0.1:3001");
    expect(limiter.getConsoleClientIp(trusted("203.0.113.1"))).toBe("unknown");
  });

  it("정규화한 한 계정의 동시 요청은 정확히 다섯 건만 허용한다", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 12 }, (_, i) =>
        attempt(i % 2 ? " ADMIN@example.test " : "admin@example.test"),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(5);
    for (const result of results) {
      if (result.status === "rejected") {
        expect(result.reason).toBeInstanceOf(limiter.ConsoleMfaRateLimited);
        expect(result.reason.retryAfterSeconds).toBe(300);
      }
    }
  });

  it("초과 거절은 예약으로 남지 않아 성공한 동시 요청 뒤 다시 시도할 수 있다", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 12 }, () => attempt("admin@example.test")),
    );
    for (const result of results) if (result.status === "fulfilled") await result.value();
    for (let i = 0; i < 5; i++) await attempt("admin@example.test");
  });

  it("계정을 바꿔도 공통 IP 예약 스무 건을 우회하지 못한다", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 30 }, (_, i) => attempt(`${i}@example.test`)),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(20);
  });

  it("성공은 자신의 예약만 한 번 환급하고 다른 실패는 보존한다", async () => {
    const successes = await Promise.all(
      Array.from({ length: 5 }, () => attempt("admin@example.test")),
    );
    await successes[0]();
    await successes[0]();
    await attempt("admin@example.test");
    await expect(attempt("admin@example.test")).rejects.toBeInstanceOf(
      limiter.ConsoleMfaRateLimited,
    );
    // 계정 초과에서 예약한 IP는 환급하므로 남은 15건은 다른 계정에 사용 가능하다.
    for (let i = 0; i < 15; i++) await attempt(`${i}@example.test`);
    await expect(attempt("other@example.test")).rejects.toBeInstanceOf(
      limiter.ConsoleMfaRateLimited,
    );
  });

  it("만료된 예약의 늦은 성공이 새 window의 실패를 환급하지 않는다", async () => {
    const lateSuccess = await attempt("admin@example.test");
    await vi.advanceTimersByTimeAsync(300_000);
    for (let i = 0; i < 5; i++) await attempt("admin@example.test");
    await lateSuccess();
    await expect(attempt("admin@example.test")).rejects.toBeInstanceOf(
      limiter.ConsoleMfaRateLimited,
    );
    for (let i = 0; i < 15; i++) await attempt(`${i}@example.test`);
    await expect(attempt("other@example.test")).rejects.toBeInstanceOf(
      limiter.ConsoleMfaRateLimited,
    );
  });

  it("성공이 많아도 계정 key 상한을 유지하고 TTL 이후 공간을 회수한다", async () => {
    for (let i = 0; i < 1_024; i++) {
      const refund = await attempt(`${i}@example.test`);
      await refund();
    }
    await expect(attempt("overflow@example.test")).rejects.toMatchObject({
      retryAfterSeconds: 300,
    });
    await vi.advanceTimersByTimeAsync(300_000);
    await expect(attempt("overflow@example.test")).resolves.toBeTypeOf("function");
  });

  it("Next의 다른 bundle에서 다시 읽어도 기존 제한을 유지한다", async () => {
    for (let i = 0; i < 5; i++) await attempt("admin@example.test");
    vi.resetModules();
    const secondBundle = await import("./console-mfa-limiter");
    await expect(
      secondBundle.reserveConsoleMfaAttempt(
        "admin@example.test",
        new Headers(),
        null,
        "enrollment",
      ),
    ).rejects.toMatchObject({
      retryAfterSeconds: 300,
    });
    expect(recordAuthLimit.mock.calls).toEqual([[null, "enrollment"]]);
  });

  it("Auth adapter만 예상 제한을 CredentialsSignin으로 변환하고 내부 장애 보고에서 제외한다", async () => {
    const { LoginRateLimited } = await import("@/auth");
    const error = new LoginRateLimited(2);
    expect(error).toMatchObject({
      type: "CredentialsSignin",
      code: "rate_limited",
      retryAfterSeconds: 2,
    });
    reportAuthError(error);
    expect(reportServerError).not.toHaveBeenCalled();
  });
});

describe("로그인/로그아웃 Action 경계", () => {
  it("Auth.js 로그인 이벤트는 MFA가 확인된 계정 ID만 기록하며 푸시 쿠키에 의존하지 않는다", async () => {
    vi.stubEnv("CONSOLE_AUTH_SECRET", "c".repeat(32));
    await import("@/auth");
    const config = await authConfig();
    const onSignIn = config.events!.signIn!;
    const id = "019a0170-0000-7000-8000-00000000002a";
    await onSignIn({ user: { id } });
    await onSignIn({ user: { mfaVerified: true, mfaVersion: 7 } });
    expect(recordAuthJsLogin).not.toHaveBeenCalled();
    const user = { id, email: "private@example.test", mfaVerified: true as const, mfaVersion: 7 };
    await onSignIn({ user });
    await config.events!.signOut!({ token: { sub: id } });
    expect(recordAuthJsLogin.mock.calls).toEqual([[id]]);
    expect(reportServerError).not.toHaveBeenCalled();
    recordAuthJsLogin.mockRejectedValueOnce(new Error(user.email));
    await onSignIn({ user });
    expect(reportServerError).toHaveBeenCalledExactlyOnceWith(
      new Error("Console login audit failed"),
      expect.objectContaining({ event: "auth.failure" }),
    );
  });

  it("로그인 성공은 쿠키 발급 후 반환하고 이동 옵션은 서버가 고정한다", async () => {
    const { signIn } = await import("@/auth");
    authSignIn.mockResolvedValue("http://127.0.0.1:3001/admin");
    const data = new FormData();
    data.set("email", "admin@example.test");
    data.set("password", "fixture-password");
    data.set("otp", "123456");
    data.set("redirectTo", "https://evil.invalid");
    data.set("redirect", "true");
    await expect(signIn(data)).resolves.toBeUndefined();
    expect(authSignIn).toHaveBeenCalledExactlyOnceWith("credentials", {
      email: "admin@example.test",
      password: "fixture-password",
      otp: "123456",
      redirectTo: "/admin",
      redirect: false,
    });
  });
  it("예상 제한을 일반 credentials 실패보다 먼저 대기 응답으로 번역한다", async () => {
    const { signIn, LoginRateLimited } = await import("@/auth");
    authSignIn.mockRejectedValue(new LoginRateLimited(2));
    await expect(signIn(new FormData())).resolves.toMatchObject({
      code: "RATE_LIMITED",
      retryAfterSeconds: 2,
    });
  });
  it("Origin을 거절하면 Auth.js를 호출하지 않는다", async () => {
    const { signIn, signOut } = await import("@/auth");
    getHeaders.mockResolvedValue(new Headers());
    await expect(signIn(new FormData())).resolves.toEqual({
      error: "요청 출처를 확인할 수 없습니다.",
    });
    await expect(signOut()).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(authSignIn).not.toHaveBeenCalled();
    expect(authSignOut).not.toHaveBeenCalled();
  });
  it("내부 오류를 rate limit으로 바꾸지 않는다", async () => {
    const { signIn } = await import("@/auth");
    const internal = new Error("internal failure");
    authSignIn.mockRejectedValue(internal);
    await expect(signIn(new FormData())).rejects.toBe(internal);
  });
});
