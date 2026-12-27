// @vitest-environment node

import { buildAbility } from "@oioi-bwg/server/auth/ability";
import { AppError } from "@oioi-bwg/server/errors/app-error";
import { recordSensitiveDenial } from "@oioi-bwg/server/services/console-access-audit";
import { forbidden, redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getAdminPageContext, rethrowAdminPageError } from "./admin-page-context";
import { getRequestContext, type RequestContext } from "./request-context";

vi.mock("@oioi-bwg/server/services/console-access-audit", () => ({
  recordSensitiveDenial: vi.fn(),
}));
vi.mock("./request-context", () => {
  const getRequestContext = vi.fn();
  return {
    getRequestContext,
    getRequestAuthorization: async () => ({
      context: await getRequestContext(),
      decision: "unknown",
      rejectionLogged: false,
    }),
  };
});

const redirectSignal = new Error("redirect control flow");
const forbiddenSignal = new Error("forbidden control flow");
vi.mock("next/navigation", () => ({ redirect: vi.fn(), forbidden: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(redirect).mockImplementation(() => {
    throw redirectSignal;
  });
  vi.mocked(forbidden).mockImplementation(() => {
    throw forbiddenSignal;
  });
});

describe("admin page context", () => {
  it("requests login for a guest before returning a context", async () => {
    vi.mocked(getRequestContext).mockResolvedValue({
      user: null,
      ability: buildAbility({ accountId: null, role: null }),
    });
    await expect(getAdminPageContext()).rejects.toBe(redirectSignal);
    expect(redirect).toHaveBeenCalledWith("/admin-login");
    expect(forbidden).not.toHaveBeenCalled();
  });

  it("denies an authenticated context without manage all", async () => {
    vi.mocked(getRequestContext).mockResolvedValue({
      user: { id: "019a0170-0000-7000-8000-00000000002a" },
      ability: buildAbility({ accountId: "019a0170-0000-7000-8000-00000000002a", role: "USER" }),
    });
    await expect(getAdminPageContext()).rejects.toBe(forbiddenSignal);
    expect(recordSensitiveDenial).not.toHaveBeenCalled();
    await expect(getAdminPageContext("accounts")).rejects.toBe(forbiddenSignal);
    expect(recordSensitiveDenial).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ code: "FORBIDDEN" }),
      expect.objectContaining({ user: expect.anything() }),
      "admin",
    );
    expect(redirect).not.toHaveBeenCalled();
  });

  it("returns the same request context for an administrator", async () => {
    const context: RequestContext = {
      user: { id: "019a0170-0000-7000-8000-00000000002a" },
      ability: buildAbility({ accountId: "019a0170-0000-7000-8000-00000000002a", role: "ADMIN" }),
    };
    vi.mocked(getRequestContext).mockResolvedValue(context);
    await expect(getAdminPageContext()).resolves.toBe(context);
    expect(getRequestContext).toHaveBeenCalledTimes(1);
  });

  it("keeps a context loading failure as the original error", async () => {
    const error = new Error("database unavailable");
    vi.mocked(getRequestContext).mockRejectedValue(error);
    await expect(getAdminPageContext()).rejects.toBe(error);
    expect(redirect).not.toHaveBeenCalled();
    expect(forbidden).not.toHaveBeenCalled();
  });
});

describe("admin service error translation", () => {
  it.each([
    ["UNAUTHENTICATED", redirectSignal],
    ["FORBIDDEN", forbiddenSignal],
  ] as const)("translates %s without swallowing framework control flow", (code, signal) => {
    expect(() => rethrowAdminPageError(new AppError(code))).toThrow(signal);
  });

  it.each([
    new AppError("SONG_NOT_FOUND"),
    new TypeError("unexpected render failure"),
    redirectSignal,
    forbiddenSignal,
    { code: "UNAUTHENTICATED", message: "untrusted error-shaped input" },
  ])("rethrows an untranslated failure unchanged", (error) => {
    expect.assertions(3);
    try {
      rethrowAdminPageError(error);
    } catch (actual) {
      expect(actual).toBe(error);
    }
    expect(redirect).not.toHaveBeenCalled();
    expect(forbidden).not.toHaveBeenCalled();
  });
});
