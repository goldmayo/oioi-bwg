// @vitest-environment node

import { getDatabase } from "@oioi-bwg/server/db";
import { AppError } from "@oioi-bwg/server/errors/app-error";
import { findConsoleAuthorizationFacts } from "@oioi-bwg/server/repositories/admin-mfa-repository";
import { describe, expect, it, vi } from "vitest";

import { getRequestAuthorization, getRequestContext, requireUser } from "./request-context";

import { auth } from "@/auth";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ cookie: "test=session" }) }));
const authorize = vi.hoisted(() => vi.fn());
vi.mock("@oioi-bwg/server/services/console-request-authorization", () => ({
  createConsoleRequestAuthorization: () => authorize,
}));
vi.mock("@oioi-bwg/server/db", () => ({ getDatabase: vi.fn() }));
const facts = vi.hoisted(() => vi.fn());
vi.mock("@oioi-bwg/server/repositories/admin-mfa-repository", () => ({
  findConsoleAuthorizationFacts: facts,
}));

const mockedAuth = vi.mocked(
  auth as unknown as () => Promise<{
    user: { id: string; mfaVerified?: unknown; mfaVersion?: unknown };
  } | null>,
);
const mockedGetDatabase = vi.mocked(getDatabase);
const mockedFindFacts = vi.mocked(findConsoleAuthorizationFacts);

describe("getRequestContext", () => {
  it("Better Auth에서 세션과 권한이 거절되면 Auth.js로 대체하지 않는다", async () => {
    mockedAuth.mockClear();
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "production");
    vi.stubEnv("CONSOLE_ORIGIN", "https://console.example.test");
    vi.stubEnv("CONSOLE_AUTH_MODE", "better-auth");
    vi.stubEnv("CONSOLE_AUTH_SECRET", "a".repeat(45));
    vi.stubEnv("CONSOLE_MFA_ENCRYPTION_KEY", btoa("m".repeat(32)));
    vi.stubEnv("CONSOLE_BETTER_AUTH_ORGANIZATION_ID", "019a0170-0000-7000-8000-000000000001");
    vi.stubEnv("CONSOLE_BETTER_AUTH_SECRET", btoa("x".repeat(32)));
    try {
      authorize.mockRejectedValueOnce(new AppError("UNAUTHENTICATED"));
      expect((await getRequestContext()).user).toBeNull();
      authorize.mockRejectedValueOnce(new AppError("FORBIDDEN"));
      await expect(getRequestContext()).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(authorize).toHaveBeenCalledWith("test=session");
      expect(mockedAuth).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it.each(["42", "1", "019a0170-0000-4000-8000-00000000002a"])(
    "rejects pre-cutover numeric and non-v7 sessions before DB access: %s",
    async (id) => {
      mockedFindFacts.mockClear();
      mockedAuth.mockResolvedValue({ user: { id, mfaVerified: true, mfaVersion: 1 } });
      await expect(getRequestAuthorization()).resolves.toMatchObject({
        decision: "invalid_identity",
        context: { user: null },
      });
      expect(mockedFindFacts).not.toHaveBeenCalled();
    },
  );
  it("rejects password-only, invalid proof, reset and revoked MFA sessions", async () => {
    mockedFindFacts.mockClear();
    for (const proof of [
      {},
      { mfaVerified: false, mfaVersion: 1 },
      { mfaVerified: true, mfaVersion: "1" },
    ]) {
      mockedAuth.mockResolvedValue({
        user: { id: "019a0170-0000-7000-8000-00000000002a", ...proof },
      });
      await expect(getRequestContext()).resolves.toMatchObject({ user: null });
    }
    expect(mockedFindFacts).not.toHaveBeenCalled();
    mockedAuth.mockResolvedValue({
      user: { id: "019a0170-0000-7000-8000-00000000002a", mfaVerified: true, mfaVersion: 1 },
    });
    for (const mfa of [
      { enabledAt: null, version: 1 },
      { enabledAt: "2026-10-10T00:00:00Z", version: 2 },
    ]) {
      mockedFindFacts.mockResolvedValue({
        id: "019a0170-0000-7000-8000-00000000002a",
        role: "ADMIN",
        status: "ACTIVE",
        ...mfa,
      });
      await expect(getRequestContext()).resolves.toMatchObject({ user: null });
    }
    mockedFindFacts.mockClear();
  });
  it("returns a guest context when Auth.js has no identity", async () => {
    mockedAuth.mockResolvedValue(null);

    const context = await getRequestContext();

    expect(context.user).toBeNull();
    expect(context.ability.can("read", "Song")).toBe(true);
    expect(context.ability.can("create", "Contribution")).toBe(false);
    expect(mockedFindFacts).not.toHaveBeenCalled();
  });

  it("loads only active account authorization facts", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "019a0170-0000-7000-8000-00000000002a", mfaVerified: true, mfaVersion: 1 },
    });
    mockedGetDatabase.mockReturnValue({} as never);
    mockedFindFacts.mockResolvedValue({
      id: "019a0170-0000-7000-8000-00000000002a",
      role: "ADMIN",
      status: "ACTIVE",
      enabledAt: "2026-10-10T00:00:00Z",
      version: 1,
    });

    const context = await getRequestContext();

    expect(context.user).toEqual({ id: "019a0170-0000-7000-8000-00000000002a" });
    expect(context).toHaveProperty("organizationId", null);
    expect(mockedFindFacts).toHaveBeenCalledWith(
      expect.anything(),
      "019a0170-0000-7000-8000-00000000002a",
    );
  });

  it("turns invalid or inactive identities into guest context", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "not-a-bigint", mfaVerified: true, mfaVersion: 1 },
    });
    await expect(getRequestContext()).resolves.toMatchObject({ user: null });

    mockedAuth.mockResolvedValue({
      user: { id: "019a0170-0000-7000-8000-000000000007", mfaVerified: true, mfaVersion: 1 },
    });
    mockedFindFacts.mockResolvedValue({
      id: "019a0170-0000-7000-8000-000000000007",
      role: "USER",
      status: "SUSPENDED",
      enabledAt: "2026-10-10T00:00:00Z",
      version: 1,
    });
    await expect(getRequestContext()).resolves.toMatchObject({ user: null });
  });
  it.each(["USER", "REVIEWER"] as const)(
    "revokes Console access on demotion to %s",
    async (role) => {
      mockedAuth.mockResolvedValue({
        user: { id: "019a0170-0000-7000-8000-00000000002a", mfaVerified: true, mfaVersion: 1 },
      });
      mockedFindFacts.mockResolvedValue({
        id: "019a0170-0000-7000-8000-00000000002a",
        role,
        status: "ACTIVE",
        enabledAt: "2026-10-10T00:00:00Z",
        version: 1,
      });
      await expect(getRequestContext()).resolves.toMatchObject({ user: null });
    },
  );
});

describe("requireUser", () => {
  it("throws an UNAUTHENTICATED AppError for guests", () => {
    expect(() => requireUser({ user: null, ability: { can: () => false } as never })).toThrow(
      new AppError("UNAUTHENTICATED"),
    );
  });
});

describe("AUTH-009 safe authorization decisions", () => {
  it.each([
    ["identity", "no_valid_identity", 0],
    ["proof", "mfa_proof_missing", 0],
    ["id", "invalid_identity", 0],
    ["missing", "authorization_facts_missing", 1],
    ["inactive", "account_inactive", 1],
    ["role", "admin_role_required", 1],
    ["disabled", "mfa_disabled", 1],
    ["version", "mfa_version_mismatch", 1],
    ["authorized", "authorized", 1],
  ] as const)("keeps %s separate without additional DB reads", async (mode, decision, reads) => {
    mockedAuth.mockResolvedValue(
      mode === "identity"
        ? null
        : {
            user: {
              id: mode === "id" ? "0" : "019a0170-0000-7000-8000-00000000002a",
              mfaVerified: mode !== "proof",
              mfaVersion: 1,
            },
          },
    );
    facts.mockClear();
    facts.mockResolvedValue(
      mode === "missing"
        ? undefined
        : {
            id: "019a0170-0000-7000-8000-00000000002a",
            role: mode === "role" ? "USER" : "ADMIN",
            status: mode === "inactive" ? "SUSPENDED" : "ACTIVE",
            enabledAt: mode === "disabled" ? null : "2026-10-10T00:00:00Z",
            version: mode === "version" ? 2 : 1,
          },
    );
    const state = await getRequestAuthorization();
    expect(state.decision).toBe(decision);
    expect(state.mfaVersion).toBe(mode === "authorized" ? 1 : undefined);
    expect(state.context.user !== null).toBe(mode === "authorized");
    expect(facts).toHaveBeenCalledTimes(reads);
    expect(state.context).not.toHaveProperty("decision");
  });

  it("keeps a facts database failure as the original exception", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "019a0170-0000-7000-8000-00000000002a", mfaVerified: true, mfaVersion: 1 },
    });
    const error = new Error("database outage");
    facts.mockRejectedValueOnce(error);
    await expect(getRequestAuthorization()).rejects.toBe(error);
  });
});
