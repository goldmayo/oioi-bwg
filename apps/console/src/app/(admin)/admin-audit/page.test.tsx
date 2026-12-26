import { createEmptyAbility } from "@oioi-bwg/server/auth/ability";
import { AppError } from "@oioi-bwg/server/errors/app-error";
import { beforeEach, expect, it, vi } from "vitest";

import { AuditHistory } from "./_ui/AuditHistory";
import AdminAuditPage from "./page";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), transaction: vi.fn() }));
vi.mock("@/server/auth/request-context", () => ({ getRequestAuthorization: mocks.auth }));
vi.mock("@oioi-bwg/server/db", () => ({ getDatabase: () => ({ transaction: mocks.transaction }) }));
vi.mock("@/shared/config/console-runtime", () => ({ getConsoleSessionConfig: () => ({}) }));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (location: string) => {
    throw new Error(location);
  },
  forbidden: () => {
    throw new Error("forbidden");
  },
}));
vi.mock("./_ui/AuditHistory", () => ({ AuditHistory: () => null }));

const user = { id: "019a0170-0000-7000-8000-00000000002a" };
const organizationId = "019a0170-0000-7000-8000-00000000002b";
const ability = createEmptyAbility();
ability.update([{ action: "manage", subject: "all" }]);
const context = { user, organizationId, ability };

beforeEach(() => {
  vi.resetAllMocks();
});

it("감사 화면은 조직의 슈퍼관리자만 열고 목록을 미리 조회하거나 응답을 기록하지 않는다", async () => {
  mocks.auth.mockResolvedValue({ context });
  const page = await AdminAuditPage();
  expect(page.type).toBe(AuditHistory);
  expect(page.props).toEqual({});
  expect(mocks.transaction).not.toHaveBeenCalled();
});

it.each([
  ["이전 Auth.js 관리자", { ...context, organizationId: null }],
  ["Operator", { ...context, channel: "operator" }],
  ["위임 관리자", { ...context, ability: createEmptyAbility() }],
] as const)("%s의 직접 진입은 차단하고 거절만 한 번 기록한다", async (_, denied) => {
  mocks.auth.mockResolvedValue({ context: denied });
  await expect(AdminAuditPage()).rejects.toThrow("forbidden");
  expect(mocks.transaction).toHaveBeenCalledTimes(1);
});

it("비로그인과 권한 회수로 수행자가 확인되지 않으면 조회와 감사 기록을 생략한다", async () => {
  mocks.auth.mockResolvedValueOnce({ context: { user: null, ability: createEmptyAbility() } });
  await expect(AdminAuditPage()).rejects.toThrow("/admin-access");
  mocks.auth.mockRejectedValueOnce(new AppError("FORBIDDEN"));
  await expect(AdminAuditPage()).rejects.toThrow("forbidden");
  expect(mocks.transaction).not.toHaveBeenCalled();
});
