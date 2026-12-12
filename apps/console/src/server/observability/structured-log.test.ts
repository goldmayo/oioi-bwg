// @vitest-environment node

import { afterEach, expect, it, vi } from "vitest";

import { serverLog } from "./structured-log";

afterEach(() => vi.restoreAllMocks());

it("removes sensitive fields and sends each JSON line to only one stream", () => {
  const stdout = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  const stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  serverLog.info({ event: "auth.rejected", email: "PRIVATE", otp: "PRIVATE" });
  serverLog.error({
    event: "api.unexpected_error",
    passwordHash: "PRIVATE",
    request: {
      method: "POST",
      headers: { authorization: "PRIVATE", cookie: "PRIVATE" },
      body: { password: "PRIVATE" },
      token: "PRIVATE",
      ip: "PRIVATE",
    },
  });
  expect(stdout).toHaveBeenCalledOnce();
  expect(stderr).toHaveBeenCalledOnce();
  const common = { app: "console", runtime: "node", timestamp: expect.any(String) };
  expect(JSON.parse(String(stdout.mock.calls[0]?.[0]))).toEqual({
    ...common,
    event: "auth.rejected",
    level: "info",
  });
  expect(JSON.parse(String(stderr.mock.calls[0]?.[0]))).toEqual({
    ...common,
    event: "api.unexpected_error",
    level: "error",
    request: { method: "POST" },
  });
});
