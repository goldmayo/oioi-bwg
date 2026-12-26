import { beforeEach, expect, it, vi } from "vitest";

import { buildSuperAdminAbility } from "../auth/console-ability";
import { AppError } from "../errors/app-error";
import {
  approveOperatorGrant,
  authorizeOperatorToken,
  exchangeOperatorGrant,
  revokeOperatorToken,
} from "./operator-auth-service";

const mocks = vi.hoisted(() => ({
  rollback: vi.fn(),
  authorize: vi.fn(),
  denial: vi.fn(),
  device: vi.fn(),
  token: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("../db", () => ({
  getDatabase: () => ({
    async transaction(work: (tx: object) => Promise<unknown>) {
      try {
        return await work({});
      } catch (error) {
        mocks.rollback();
        throw error;
      }
    },
  }),
}));
vi.mock("../repositories/console-admin-repository", () => ({ lockOrganization: async () => true }));
vi.mock("../repositories/operator-session-repository", () => ({
  lockOperatorAccount: async () => true,
  findOperatorSessionByDevice: mocks.device,
  findOperatorSessionByToken: mocks.token,
}));
vi.mock("./console-request-authorization", () => ({ authorizeOperatorAccount: mocks.authorize }));
vi.mock("./console-access-audit", () => ({ recordAccessDenial: mocks.denial }));

const organizationId = "019a0170-0000-7000-8000-000000000001";
const accountId = "019a0170-0000-7000-8000-000000000002";
const consoleSessionId = "019a0170-0000-7000-8000-000000000003";
const now = new Date("2026-10-31T00:00:00Z");
const bearer = "oioi_" + "a".repeat(64);
const row = { organizationId, accountId, consoleSessionId, mfaVersion: 1 };
const ctx = { user: { id: accountId }, ability: buildSuperAdminAbility(), organizationId };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.device.mockResolvedValue({ ...row, expiresAt: "2026-10-31T00:05:00Z" });
  mocks.token.mockResolvedValue({ ...row, tokenExpiresAt: "2026-10-31T08:00:00Z" });
  mocks.authorize.mockRejectedValue(new AppError("FORBIDDEN"));
});

it.each([
  [
    "승인",
    "console",
    () => approveOperatorGrant(ctx, 1, "ABCD-2345", now, { id: consoleSessionId, organizationId }),
  ],
  ["교환", "operator", () => exchangeOperatorGrant("b".repeat(64), now, organizationId)],
  ["해제", "operator", () => revokeOperatorToken(bearer, now, organizationId)],
] as const)(
  "%s 중 권한 회수는 롤백한 뒤 확인한 수행자만 한 번 기록한다",
  async (_, channel, run) => {
    await expect(run()).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mocks.rollback).toHaveBeenCalledBefore(mocks.denial);
    expect(mocks.denial).toHaveBeenCalledExactlyOnceWith(
      { organizationId, actor: { channel, accountId } },
      "operator",
    );
  },
);

it("해제 전 검사에서 거절된 경우만 기록하고 일반 토큰 조회는 제외한다", async () => {
  await expect(authorizeOperatorToken(bearer, now, organizationId)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  expect(mocks.denial).not.toHaveBeenCalled();
  await expect(authorizeOperatorToken(bearer, now, organizationId, "revoke")).rejects.toMatchObject(
    { code: "FORBIDDEN" },
  );
  expect(mocks.denial).toHaveBeenCalledExactlyOnceWith(
    { organizationId, actor: { channel: "operator", accountId } },
    "operator",
  );
});

it("미확인 토큰, MFA 만료와 승인 대기 중인 교환에는 거절 이력을 남기지 않는다", async () => {
  mocks.token.mockResolvedValueOnce(null);
  await expect(revokeOperatorToken(bearer, now, organizationId)).rejects.toMatchObject({
    code: "UNAUTHENTICATED",
  });
  mocks.authorize.mockRejectedValueOnce(new AppError("UNAUTHENTICATED"));
  await expect(revokeOperatorToken(bearer, now, organizationId)).rejects.toMatchObject({
    code: "UNAUTHENTICATED",
  });
  mocks.device.mockResolvedValueOnce({ organizationId, expiresAt: "2026-10-31T00:05:00Z" });
  await expect(exchangeOperatorGrant("b".repeat(64), now, organizationId)).resolves.toEqual({
    status: "pending",
  });
  expect(mocks.denial).not.toHaveBeenCalled();
});
