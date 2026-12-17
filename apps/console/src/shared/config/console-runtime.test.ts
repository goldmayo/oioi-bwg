import { describe, expect, it, vi } from "vitest";

import {
  getConsoleAuthMode,
  getConsoleCookies,
  getConsoleRuntimeConfig,
  getConsoleSessionConfig,
  isLegacyConsoleAuthEnabled,
} from "./console-runtime";

const secret = "console-local-test-secret-at-least-32-chars";
const deployed = {
  CONSOLE_AUTH_MODE: "better-auth",
  CONSOLE_ORIGIN: "https://console.example.com",
  CONSOLE_AUTH_SECRET: secret,
  CONSOLE_BETTER_AUTH_ORGANIZATION_ID: "019a0170-0000-7000-8000-000000000001",
  CONSOLE_BETTER_AUTH_SECRET: btoa("s".repeat(32)),
  CONSOLE_MFA_ENCRYPTION_KEY: btoa("m".repeat(32)),
};
describe("Console runtime isolation", () => {
  it("배포 환경은 완전한 전환 설정만 허용하고 부분 설정은 이전 인증으로 복귀하지 않는다", ({
    onTestFinished,
  }) => {
    onTestFinished(() => {
      vi.unstubAllEnvs();
    });
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "production");
    expect(getConsoleAuthMode(deployed).mode).toBe("better-auth");
    expect(getConsoleSessionConfig(deployed)).toEqual({
      baseURL: deployed.CONSOLE_ORIGIN,
      organizationId: deployed.CONSOLE_BETTER_AUTH_ORGANIZATION_ID,
      secret: deployed.CONSOLE_BETTER_AUTH_SECRET,
    });
    for (const patch of [
      { CONSOLE_AUTH_MODE: undefined },
      { CONSOLE_AUTH_MODE: "typo" },
      { CONSOLE_AUTH_MODE: "disabled" },
      { CONSOLE_ORIGIN: "http://localhost:3001" },
      { CONSOLE_ORIGIN: undefined },
      { CONSOLE_BETTER_AUTH_ORGANIZATION_ID: "bad" },
      { CONSOLE_BETTER_AUTH_ORGANIZATION_ID: undefined },
      { CONSOLE_BETTER_AUTH_SECRET: undefined },
      { CONSOLE_BETTER_AUTH_SECRET: "x".repeat(32) },
      { CONSOLE_MFA_ENCRYPTION_KEY: deployed.CONSOLE_BETTER_AUTH_SECRET },
      { CONSOLE_AUTH_SECRET: deployed.CONSOLE_BETTER_AUTH_SECRET },
      { AUTH_SECRET: deployed.CONSOLE_BETTER_AUTH_SECRET },
      { CONSOLE_MFA_ENROLLMENT_ENABLED: "true" },
      { CONSOLE_LOCAL_BETTER_AUTH_SECRET: secret },
    ]) {
      const env = { ...deployed, ...patch };
      expect(isLegacyConsoleAuthEnabled(env)).toBe(false);
      expect(() => getConsoleAuthMode(env)).toThrow();
    }
  });
  it("중단 모드에서는 어느 인증 세션도 선택하지 않는다", () => {
    const stopped = { CONSOLE_AUTH_MODE: "disabled" };
    expect(getConsoleAuthMode(stopped).mode).toBe("disabled");
    expect(isLegacyConsoleAuthEnabled(stopped)).toBe(false);
    expect(() => getConsoleSessionConfig(stopped)).toThrow();
  });
  it("기존 경로가 기본이며 배포 환경·잘못된 로컬 설정은 세션 전환을 거부한다", ({
    onTestFinished,
  }) => {
    onTestFinished(() => {
      vi.unstubAllEnvs();
    });
    const config = {
      CONSOLE_LOCAL_BETTER_AUTH_ORGANIZATION_ID: "019a0170-0000-7000-8000-000000000001",
      CONSOLE_LOCAL_BETTER_AUTH_SECRET: secret,
    };
    expect(getConsoleSessionConfig({})).toBeNull();
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "production");
    expect(() => getConsoleSessionConfig(config)).toThrow();
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "local");
    for (const env of [
      { ...config, CONSOLE_ORIGIN: "https://console.example.com" },
      { ...config, CONSOLE_AUTH_SECRET: secret },
      { ...config, CONSOLE_LOCAL_BETTER_AUTH_SECRET: undefined },
    ])
      expect(() => getConsoleSessionConfig(env)).toThrow();
  });
  it("requires a dedicated secret and accepts a loopback origin", () => {
    expect(getConsoleRuntimeConfig({ CONSOLE_AUTH_SECRET: secret })).toEqual({
      origin: "http://127.0.0.1:3001",
      secret,
    });
    for (const env of [
      {},
      { CONSOLE_AUTH_SECRET: "short" },
      { CONSOLE_AUTH_SECRET: secret, AUTH_SECRET: secret },
    ]) {
      expect(() => getConsoleRuntimeConfig(env)).toThrow();
    }
  });
  it.each([
    "https://user:pass@console.example.com",
    "https://console.example.com?",
    "https://console.example.com#",
    "https://console.example.com/admin",
    "https://console.example.com/?q=1",
    "https://console.example.com/#hash",
    "https://console.example.com:0",
    " https://console.example.com",
    "https:console.example.com",
    "http://example.com",
    "http://localhost.evil.test",
    "http://user@localhost",
    "http://localhost/admin",
  ])("rejects an invalid origin: %s", (origin) => {
    expect(() =>
      getConsoleRuntimeConfig({ CONSOLE_AUTH_SECRET: secret, CONSOLE_ORIGIN: origin }),
    ).toThrow();
  });
  it.each(["https://console.example.com", "https://console.example.com:8443", "http://[::1]:3001"])(
    "accepts an explicit origin: %s",
    (origin) => {
      expect(
        getConsoleRuntimeConfig({ CONSOLE_AUTH_SECRET: secret, CONSOLE_ORIGIN: origin }).origin,
      ).toBe(origin);
    },
  );
  it("protects all HTTPS cookies without sharing the Web namespace", () => {
    for (const cookie of Object.values(getConsoleCookies("https://console.example.com"))) {
      expect(cookie.options).toEqual({ httpOnly: true, sameSite: "lax", path: "/", secure: true });
      expect(cookie.options).not.toHaveProperty("domain");
      expect(cookie.name).toMatch(/^oioi-console\./);
    }
  });
  it("uses distinct host-only cookies with HTTP-only SameSite protections", () => {
    for (const cookie of Object.values(getConsoleCookies("http://127.0.0.1:3001"))) {
      expect(cookie.name).toMatch(/^oioi-console\./);
      expect(cookie.options).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });
      expect(cookie.options).not.toHaveProperty("domain");
    }
  });
});
