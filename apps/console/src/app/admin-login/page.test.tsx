import { afterEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  context: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(path);
  }),
}));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/server/auth/request-context", () => ({ getRequestContext: mocks.context }));
vi.mock("@/features/auth", () => ({ LazyLoginForm: () => null }));
import Page from "./page";
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
it("인증 중단 안내는 로그인 세션과 자격 증명을 요청하지 않는다", async () => {
  vi.stubEnv("CONSOLE_AUTH_MODE", "disabled");
  const result = await Page({ searchParams: Promise.resolve({}) });
  expect(result.type).toBe("main");
  expect(mocks.context).not.toHaveBeenCalled();
  expect(mocks.redirect).not.toHaveBeenCalled();
});
it("전환 후 기존 로그인 주소에서는 고정된 Better Auth 경로만 사용한다", async () => {
  vi.stubEnv("NEXT_PUBLIC_APP_ENV", "production");
  vi.stubEnv("CONSOLE_ORIGIN", "https://console.example.test");
  vi.stubEnv("CONSOLE_AUTH_MODE", "better-auth");
  vi.stubEnv("CONSOLE_OPERATOR_ENABLED", "true");
  vi.stubEnv("CONSOLE_AUTH_SECRET", "a".repeat(45));
  vi.stubEnv("CONSOLE_MFA_ENCRYPTION_KEY", btoa("m".repeat(32)));
  vi.stubEnv("CONSOLE_BETTER_AUTH_SECRET", btoa("b".repeat(32)));
  vi.stubEnv("CONSOLE_BETTER_AUTH_ORGANIZATION_ID", "019a0170-0000-7000-8000-000000000001");
  mocks.context.mockResolvedValue({ user: null });
  await expect(
    Page({ searchParams: Promise.resolve({ next: "https://evil.test" }) }),
  ).rejects.toThrow(/^\/admin-access$/);
  await expect(Page({ searchParams: Promise.resolve({ next: "operator" }) })).rejects.toThrow(
    "/admin-access?next=operator",
  );
});
it.each(["https://evil.test", "//evil.test", "/operator-connect", ["operator"], undefined])(
  "임의 next=%s는 로그인 후 관리 화면으로 제한한다",
  async (next) => {
    vi.stubEnv("CONSOLE_OPERATOR_ENABLED", "true");
    mocks.context.mockResolvedValue({ user: { id: "fixture" } });
    await expect(Page({ searchParams: Promise.resolve({ next }) })).rejects.toThrow("/admin");
    expect(mocks.redirect).toHaveBeenCalledWith("/admin");
  },
);
it("operator 요청은 활성 상태에서만 승인 화면으로 복귀한다", async () => {
  mocks.context.mockResolvedValue({ user: { id: "fixture" } });
  vi.stubEnv("CONSOLE_OPERATOR_ENABLED", "true");
  await expect(Page({ searchParams: Promise.resolve({ next: "operator" }) })).rejects.toThrow(
    "/operator-connect",
  );
  vi.stubEnv("CONSOLE_OPERATOR_ENABLED", "false");
  await expect(Page({ searchParams: Promise.resolve({ next: "operator" }) })).rejects.toThrow(
    "/admin",
  );
});
