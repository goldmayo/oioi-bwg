import { createEmptyAbility } from "@oioi-bwg/server/auth/ability";
import { afterEach, expect, it, vi } from "vitest";

import { getRequestContext } from "@/server/auth/request-context";

import AdminAccessPage from "./admin-access/page";
import ConsolePage from "./page";

vi.mock("next/server", () => ({ connection: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(path);
  },
  forbidden: () => {
    throw new Error("forbidden");
  },
}));
vi.mock("@/server/auth/request-context", () => ({ getRequestContext: vi.fn() }));
vi.mock("@/server/auth/admin-access", () => ({ adminAccessEnabled: () => true }));
vi.mock("./admin-access/_ui/admin-access-form", () => ({ AdminAccessForm: () => null }));
vi.mock("@/shared/config/console-runtime", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/config/console-runtime")>()),
  getConsoleSessionConfig: () => ({ organizationId: "fixture" }),
}));

afterEach(() => vi.unstubAllEnvs());

it.each([
  ["guest", true, "/admin-access"],
  ["super", true, "/admin"],
  ["carousel", false, "/admin/home-carousel"],
  ["both", true, "/admin/home-carousel"],
  ["operator", true, "/operator-connect"],
  ["operator", false, "forbidden"],
  ["empty", true, "forbidden"],
] as const)("로그인 후 %s 계정을 %s 설정에서 %s 경로로 보낸다", async (role, enabled, expected) => {
  vi.stubEnv("CONSOLE_OPERATOR_ENABLED", String(enabled));
  const ability = createEmptyAbility();
  if (role === "super") ability.update([{ action: "manage", subject: "all" }]);
  if (role === "carousel" || role === "both")
    ability.update([{ action: "read", subject: "HomeCarousel" }]);
  if (role === "operator" || role === "both") {
    ability.update([...ability.rules, { action: ["read", "register"], subject: "WaveformSource" }]);
  }
  vi.mocked(getRequestContext).mockResolvedValue({
    user: role === "guest" ? null : { id: "fixture" },
    ability,
  });
  await expect(ConsolePage()).rejects.toMatchObject({ message: expected });
});

it.each([
  ["operator", true, true],
  ["operator", false, false],
  ["/operator-connect", true, false],
] as const)(
  "새 로그인 경로에서 next=%s, 활성화=%s이면 승인 복귀 여부는 %s다",
  async (next, enabled, expected) => {
    vi.stubEnv("CONSOLE_OPERATOR_ENABLED", String(enabled));
    const page = await AdminAccessPage({ searchParams: Promise.resolve({ next }) });
    expect(page.props.children.props.operator).toBe(expected);
  },
);
