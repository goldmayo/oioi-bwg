import { createEmptyAbility } from "@oioi-bwg/server/auth/ability";
import { afterEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  denial: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("not-found");
  }),
  redirect: vi.fn((path: string) => {
    throw new Error(path);
  }),
}));
vi.mock("@/features/auth", () => ({ ConsoleSessionBoundary: () => null }));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("next/navigation", () => ({
  notFound: mocks.notFound,
  redirect: mocks.redirect,
  forbidden: () => {
    throw new Error("forbidden");
  },
}));
vi.mock("@/server/auth/request-context", () => ({ getRequestAuthorization: mocks.auth }));
vi.mock("@oioi-bwg/server/services/console-access-audit", () => ({
  recordAccessDenial: mocks.denial,
}));
vi.mock("./_ui/operator-connect-form", () => ({ OperatorConnectForm: () => null }));
import Page from "./page";
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
it("비활성 상태에서는 DB 인증보다 먼저 404로 닫는다", async () => {
  vi.stubEnv("CONSOLE_OPERATOR_ENABLED", "false");
  await expect(Page()).rejects.toThrow("not-found");
  expect(mocks.auth).not.toHaveBeenCalled();
});
it("현재 MFA 로그인 없는 요청은 고정된 로그인 복귀값으로 보낸다", async () => {
  vi.stubEnv("CONSOLE_OPERATOR_ENABLED", "true");
  mocks.auth.mockResolvedValue({ context: { user: null } });
  await expect(Page()).rejects.toThrow("/admin-login?next=operator");
  expect(mocks.denial).not.toHaveBeenCalled();
  const organizationId = "019a0170-0000-7000-8000-000000000002";
  const accountId = "019a0170-0000-7000-8000-00000000002a";
  mocks.auth.mockResolvedValue({
    context: {
      user: { id: accountId },
      organizationId,
      ability: { can: (action: string) => action === "read" },
    },
    mfaVersion: 1,
  });
  await expect(Page()).rejects.toThrow("forbidden");
  expect(mocks.denial).toHaveBeenCalledExactlyOnceWith(
    { organizationId, actor: { channel: "console", accountId } },
    "operator",
  );
});

it.each([
  ["operator", null],
  ["both", "/admin/home-carousel"],
  ["super", "/admin"],
] as const)("승인 후 %s 계정의 업무로만 복귀한다", async (role, returnTo) => {
  vi.stubEnv("CONSOLE_OPERATOR_ENABLED", "true");
  const ability = createEmptyAbility();
  ability.update([{ action: ["read", "register"], subject: "WaveformSource" }]);
  if (role === "both")
    ability.update([...ability.rules, { action: "read", subject: "HomeCarousel" }]);
  if (role === "super") ability.update([{ action: "manage", subject: "all" }]);
  mocks.auth.mockResolvedValue({
    context: {
      user: { id: "019a0170-0000-7000-8000-00000000002a" },
      ability,
      organizationId: null,
    },
    mfaVersion: 1,
  });
  expect((await Page()).props.children.props.children.props.returnTo).toBe(returnTo);
  expect(mocks.denial).not.toHaveBeenCalled();
});
