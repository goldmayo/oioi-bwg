// @vitest-environment node
import { createEmptyAbility } from "@oioi-bwg/server/auth/ability";
import { beforeEach, expect, it, vi } from "vitest";

import { GET, HEAD } from "./route";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), transaction: vi.fn(), report: vi.fn() }));
vi.mock("@/server/auth/request-context", () => ({ getRequestAuthorization: mocks.auth }));
vi.mock("@oioi-bwg/server/db", () => ({ getDatabase: () => ({ transaction: mocks.transaction }) }));
vi.mock("@/server/observability/server-error-reporter", () => ({
  reportServerError: mocks.report,
}));
const user = { id: "019a0170-0000-7000-8000-000000000001" };
const ability = createEmptyAbility();
ability.update([{ action: "manage", subject: "all" }]);
const organizationId = "019a0170-0000-7000-8000-000000000002";
const context = { user, organizationId, ability };
const request = (suffix = "", source = "direct") =>
  new Request("http://127.0.0.1:3001/api/admin/audit" + suffix, {
    headers: { "X-Console-Query-Source": source },
  });
beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ context });
});

it("HEAD·비허용 필터·잘못된 커서·중복 조건은 조회를 실행하지 않는다", async () => {
  expect(HEAD().status).toBe(405);
  for (const req of [
    request("?q=private"),
    request("?scope=all&scope=admin"),
    request("?scope=private"),
    request("?cursor=private"),
    request("", "private"),
  ]) {
    const response = await GET(req);
    expect(response.status).toBe(400);
    expect(await response.text()).not.toContain("private");
    expect(response.headers.get("Cache-Control")).toContain("no-store");
  }
  expect(mocks.transaction).not.toHaveBeenCalled();
});
it.each([
  [{ ...context, organizationId: null }, 403],
  [{ ...context, channel: "operator" }, 403],
  [{ ...context, ability: createEmptyAbility() }, 403],
  [{ user: null, ability: createEmptyAbility() }, 401],
] as const)("직접 API 호출 시 자격 없는 세션으로 조회 불가 %#", async (ctx, status) => {
  mocks.auth.mockResolvedValue({ context: ctx });
  const response = await GET(request());
  expect(response.status).toBe(status);
  expect(response.headers.get("Cache-Control")).toContain("no-store");
  expect(mocks.transaction).toHaveBeenCalledTimes(status === 401 ? 0 : 1);
  expect(mocks.report).not.toHaveBeenCalled();
});

it("조회 실패를 한 번만 보고하며 원문을 진단에 전달하지 않는다", async () => {
  mocks.transaction.mockRejectedValueOnce(new Error("private"));
  const response = await GET(request());
  expect(response.status).toBe(500);
  expect(await response.text()).not.toContain("private");
  expect(mocks.report).toHaveBeenCalledExactlyOnceWith(
    new Error("CONSOLE_AUDIT_QUERY_FAILED"),
    expect.anything(),
  );
});
