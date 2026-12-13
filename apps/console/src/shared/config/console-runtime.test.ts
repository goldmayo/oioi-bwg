import { describe, expect, it, vi } from "vitest";

import {
  getConsoleCookies,
  getConsoleRuntimeConfig,
  getLocalConsoleSessionConfig,
} from "./console-runtime";

const secret = "console-local-test-secret-at-least-32-chars";
describe("Console runtime isolation", () => {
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
    expect(getLocalConsoleSessionConfig({})).toBeNull();
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "production");
    expect(() => getLocalConsoleSessionConfig(config)).toThrow();
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "local");
    for (const env of [
      { ...config, CONSOLE_ORIGIN: "https://console.example.com" },
      { ...config, CONSOLE_AUTH_SECRET: secret },
      { ...config, CONSOLE_LOCAL_BETTER_AUTH_SECRET: undefined },
    ])
      expect(() => getLocalConsoleSessionConfig(env)).toThrow();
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
