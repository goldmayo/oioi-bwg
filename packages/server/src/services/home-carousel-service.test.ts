import { beforeEach, expect, it, vi } from "vitest";

import { buildAbility } from "../auth/ability";
import { buildDelegatedConsoleAbility } from "../auth/console-ability";
import type { RequestContext } from "../auth/request-context";

const repository = vi.hoisted(() => ({
  findHomeCarousel: vi.fn(),
  findPublishedHomeCarousel: vi.fn(),
  saveHomeCarouselDraft: vi.fn(),
  setHomeCarouselPublication: vi.fn(),
}));
const database = vi.hoisted(() => vi.fn());
vi.mock("../db", () => ({ getDatabase: database }));
vi.mock("../repositories/home-carousel-repository", () => repository);
import {
  getAdminHomeCarousel,
  getPublicHomeCarousel,
  saveAdminHomeCarouselDraft,
  publishAdminHomeCarousel,
  unpublishAdminHomeCarousel,
} from "./home-carousel-service";

beforeEach(() => vi.resetAllMocks());

const user = { id: "019a0170-0000-7000-8000-000000000001" };

it("전환 전 ADMIN의 공개와 전체 숨김은 기존 버전 검사를 유지한다", async () => {
  const ctx = { user, ability: buildAbility({ accountId: user.id, role: "ADMIN" }) };
  const stale = { expectedLockVersion: 1 };
  for (const change of [publishAdminHomeCarousel, unpublishAdminHomeCarousel]) {
    await expect(change(ctx, stale)).rejects.toMatchObject({ code: "HOME_CAROUSEL_CONFLICT" });
  }
  expect(repository.findHomeCarousel).toHaveBeenCalledTimes(2);
  expect(repository.setHomeCarouselPublication).not.toHaveBeenCalled();
});

it("조회 전용 관리자는 초안을 조회할 수 있고 저장은 DB 접근 전에 거부된다", async () => {
  const ctx = { user, ability: buildDelegatedConsoleAbility({ HomeCarousel: ["read"] }) };
  await expect(
    saveAdminHomeCarouselDraft(ctx, { expectedLockVersion: 0, items: [] }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(database).not.toHaveBeenCalled();
  await expect(getAdminHomeCarousel(ctx)).resolves.toMatchObject({ lockVersion: 0 });
});

it("초안 편집자는 저장할 수 있지만 공개와 전체 숨김은 실행할 수 없다", async () => {
  const ctx = { user, ability: buildDelegatedConsoleAbility({ HomeCarousel: ["read", "update"] }) };
  const version = { expectedLockVersion: 0 };
  await expect(publishAdminHomeCarousel(ctx, version)).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(unpublishAdminHomeCarousel(ctx, version)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  expect(database).not.toHaveBeenCalled();
  repository.saveHomeCarouselDraft.mockResolvedValue({
    id: user.id,
    lockVersion: 1,
    draftSlides: [],
    publishedSlides: [],
    updatedAt: new Date(),
  });
  await expect(saveAdminHomeCarouselDraft(ctx, { ...version, items: [] })).resolves.toMatchObject({
    lockVersion: 1,
  });
  expect(repository.setHomeCarouselPublication).not.toHaveBeenCalled();
});

it.each([
  [null, "UNAUTHENTICATED"],
  ["USER", "FORBIDDEN"],
  ["REVIEWER", "FORBIDDEN"],
] as const)("CAROUSEL-001 %s의 관리 조회·저장은 DB 접근 전에 거절한다", async (role, code) => {
  const accountId = role ? user.id : null;
  const context = {
    user: accountId ? { id: accountId } : null,
    ability: buildAbility({ accountId, role }),
  } as RequestContext;
  await expect(getAdminHomeCarousel(context)).rejects.toMatchObject({ code });
  await expect(
    saveAdminHomeCarouselDraft(context, { expectedLockVersion: 0, items: [] }),
  ).rejects.toMatchObject({ code });
  expect(database).not.toHaveBeenCalled();
  await expect(publishAdminHomeCarousel(context, { expectedLockVersion: 1 })).rejects.toMatchObject(
    { code },
  );
  await expect(
    unpublishAdminHomeCarousel(context, { expectedLockVersion: 1 }),
  ).rejects.toMatchObject({ code });
  expect(database).not.toHaveBeenCalled();
});

it("CAROUSEL-002 공개 조회는 빈 구성과 저장 계약 위반·DB 장애를 구분한다", async () => {
  repository.findPublishedHomeCarousel.mockResolvedValue(undefined);
  await expect(getPublicHomeCarousel()).resolves.toEqual({ items: [] });
  repository.findPublishedHomeCarousel.mockResolvedValue({ items: [{ name: "비공개 관리 이름" }] });
  await expect(getPublicHomeCarousel()).rejects.toThrow(
    "Stored public home carousel contract violation",
  );
  const error = new Error("database unavailable");
  repository.findPublishedHomeCarousel.mockRejectedValue(error);
  await expect(getPublicHomeCarousel()).rejects.toBe(error);
});
