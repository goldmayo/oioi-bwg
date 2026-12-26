import { beforeEach, expect, it, vi } from "vitest";

import { buildAbility } from "../auth/ability";
import { buildDelegatedConsoleAbility } from "../auth/console-ability";
import type { RequestContext } from "../auth/request-context";
import { createEntityId } from "../db/entity-id";

const repository = vi.hoisted(() => ({
  findHomeCarousel: vi.fn(),
  findPublishedHomeCarousel: vi.fn(),
  saveHomeCarouselDraft: vi.fn(),
  setHomeCarouselPublication: vi.fn(),
}));
const database = vi.hoisted(() => vi.fn());
const insertAudit = vi.hoisted(() => vi.fn());
vi.mock("../db", () => ({ getDatabase: database }));
vi.mock("../repositories/console-audit-repository", () => ({ insertConsoleAudit: insertAudit }));
vi.mock("../repositories/home-carousel-repository", () => repository);
vi.mock("../storage/upload-public-asset", () => ({
  getPublicAssetBaseUrl: () => "https://assets.example.test",
}));
import {
  getAdminHomeCarousel,
  getPublicHomeCarousel,
  saveAdminHomeCarouselDraft,
  publishAdminHomeCarousel,
  unpublishAdminHomeCarousel,
} from "./home-carousel-service";

const tx = {};
beforeEach(() => {
  vi.resetAllMocks();
  database.mockReturnValue({ transaction: (work: (tx: object) => unknown) => work(tx) });
});

const organizationId = createEntityId();
const user = { id: "019a0170-0000-7000-8000-000000000001" };
const slide = {
  id: "019a0170-0000-7000-8000-000000000002",
  name: "첫 이미지",
  alt: "공연 안내",
  href: null,
  isEnabled: true,
  image: {
    url: "https://assets.example.test/images/home-carousel/019a0170-0000-7000-8000-000000000003.webp",
    width: 800,
    height: 400,
  },
};
const current = {
  id: user.id,
  lockVersion: 1,
  draftSlides: [slide],
  publishedSlides: [],
  updatedAt: new Date(),
};

it("전환 전 ADMIN의 공개와 전체 숨김은 기존 버전 검사를 유지한다", async () => {
  const ctx = {
    organizationId: null,
    user,
    ability: buildAbility({ accountId: user.id, role: "ADMIN" }),
  };
  const stale = { expectedLockVersion: 1 };
  for (const change of [publishAdminHomeCarousel, unpublishAdminHomeCarousel]) {
    await expect(change(ctx, stale)).rejects.toMatchObject({ code: "HOME_CAROUSEL_CONFLICT" });
  }
  expect(repository.findHomeCarousel).toHaveBeenCalledTimes(2);
  expect(repository.setHomeCarouselPublication).not.toHaveBeenCalled();
});

it.each([{ HomeCarousel: ["read"] }, { HomeCarousel: ["read", "upload"] }])(
  "조회 가능한 역할도 저장 권한이 없으면 DB 접근 전에 거절한다 (%j)",
  async (permissions) => {
    const ctx = { user, ability: buildDelegatedConsoleAbility(permissions) };
    await expect(
      saveAdminHomeCarouselDraft(ctx, { expectedLockVersion: 0, items: [] }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(database).not.toHaveBeenCalled();
    await expect(getAdminHomeCarousel(ctx)).resolves.toMatchObject({ lockVersion: 0 });
  },
);

it("업로드 권한이 없어도 항목마다 원래 이미지를 유지하면 순서를 바꾸고 삭제할 수 있다", async () => {
  const ctx = {
    organizationId,
    user,
    ability: buildDelegatedConsoleAbility({ HomeCarousel: ["read", "update"] }),
  };
  const second = {
    ...slide,
    id: "019a0170-0000-7000-8000-000000000004",
    image: { ...slide.image, url: slide.image.url.replace("webp", "png") },
  };
  repository.findHomeCarousel.mockResolvedValue({ ...current, draftSlides: [slide, second] });
  await expect(
    saveAdminHomeCarouselDraft(ctx, {
      expectedLockVersion: 1,
      items: [{ ...slide, image: second.image }],
    }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(repository.saveHomeCarouselDraft).not.toHaveBeenCalled();
  for (const items of [[second, slide], [second]]) {
    repository.saveHomeCarouselDraft.mockResolvedValue({
      ...current,
      lockVersion: 2,
      draftSlides: items,
    });
    await expect(
      saveAdminHomeCarouselDraft(ctx, { expectedLockVersion: 1, items }),
    ).resolves.toMatchObject({ draftSlides: items });
  }
  expect(insertAudit).toHaveBeenCalledTimes(2);
  expect(insertAudit).toHaveBeenNthCalledWith(
    2,
    tx,
    expect.objectContaining({
      details: {
        carouselId: current.id,
        version: 2,
        changes: [{ slideId: slide.id, kind: "removed" }],
      },
    }),
  );
});

it("초안 편집자는 기존 항목을 편집하되 업로드 권한 없이 이미지나 치수를 바꿀 수 없다", async () => {
  const ctx = {
    organizationId,
    user,
    ability: buildDelegatedConsoleAbility({ HomeCarousel: ["read", "update"] }),
  };
  repository.findHomeCarousel.mockResolvedValue(current);
  const { image } = slide;
  for (const item of [
    { ...slide, id: undefined },
    { ...slide, image: { ...image, url: image.url.replace("003.webp", "004.webp") } },
    { ...slide, image: { ...image, width: 1 } },
    { ...slide, image: { ...image, height: 1 } },
  ]) {
    await expect(
      saveAdminHomeCarouselDraft(ctx, { expectedLockVersion: 1, items: [item] }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  }
  expect(repository.saveHomeCarouselDraft).not.toHaveBeenCalled();
  const items = [{ ...slide, name: "수정한 이름", isEnabled: false }];
  repository.saveHomeCarouselDraft.mockResolvedValue({
    ...current,
    lockVersion: 2,
    draftSlides: items,
  });
  await expect(
    saveAdminHomeCarouselDraft(ctx, { expectedLockVersion: 1, items }),
  ).resolves.toMatchObject({ draftSlides: items });
  expect(repository.saveHomeCarouselDraft).toHaveBeenCalledOnce();
  expect(insertAudit).toHaveBeenCalledOnce();
});

it("조회·저장·업로드를 모두 위임받으면 이미지를 교체할 수 있지만 공개와 숨김은 거절한다", async () => {
  const ability = buildDelegatedConsoleAbility({ HomeCarousel: ["read", "update", "upload"] });
  const ctx = { organizationId, user, ability };
  const version = { expectedLockVersion: 1 };
  const items = [
    { ...slide, image: { ...slide.image, url: slide.image.url.replace("webp", "png") } },
  ];
  repository.findHomeCarousel.mockResolvedValue(current);
  repository.saveHomeCarouselDraft.mockResolvedValue({
    ...current,
    lockVersion: 2,
    draftSlides: items,
  });
  await expect(saveAdminHomeCarouselDraft(ctx, { ...version, items })).resolves.toMatchObject({
    draftSlides: items,
  });
  for (const change of [publishAdminHomeCarousel, unpublishAdminHomeCarousel]) {
    await expect(change(ctx, version)).rejects.toMatchObject({ code: "FORBIDDEN" });
  }
  expect(repository.setHomeCarouselPublication).not.toHaveBeenCalled();
  expect(insertAudit).toHaveBeenCalledOnce();
  expect(insertAudit).toHaveBeenCalledWith(
    tx,
    expect.objectContaining({
      details: {
        carouselId: current.id,
        version: 2,
        changes: [{ slideId: slide.id, kind: "edited" }],
      },
    }),
  );
});

it("초안 편집자는 저장할 수 있지만 공개와 전체 숨김은 실행할 수 없다", async () => {
  const ctx = {
    organizationId,
    user,
    ability: buildDelegatedConsoleAbility({ HomeCarousel: ["read", "update"] }),
  };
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
  expect(insertAudit).not.toHaveBeenCalled();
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
