import { beforeEach, expect, it, vi } from "vitest";

import { buildAbility } from "../auth/ability";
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

it("파생본을 초안·공개 snapshot에 보존하고 다른 UUID·origin의 파일은 저장하지 않는다", async () => {
  vi.stubEnv("ASSETS_PUBLIC_BASE_URL", "https://assets.example.test");
  try {
    const id = "019a0170-0000-7000-8000-000000000001";
    const url = `https://assets.example.test/images/home-carousel/${id}.webp`;
    const image = {
      url,
      width: 768,
      height: 288,
      variants: [
        { url: url.replace(".webp", "-w480.webp"), width: 480, height: 180 },
        { url, width: 768, height: 288 },
      ],
    };
    const draft = { id, image, name: "안내", alt: "홈 안내", isEnabled: true, href: null };
    const row = {
      id,
      lockVersion: 1,
      draftSlides: [draft],
      publishedSlides: [],
      updatedAt: "2026-12-03T00:00:00Z",
      publishedAt: null,
    };
    const context = { user: { id }, ability: buildAbility({ accountId: id, role: "ADMIN" }) };
    repository.findHomeCarousel.mockResolvedValue(row);
    repository.saveHomeCarouselDraft.mockResolvedValue(row);
    await expect(
      saveAdminHomeCarouselDraft(context, { expectedLockVersion: 1, items: [draft] }),
    ).resolves.toMatchObject({ draftSlides: [{ image }] });
    repository.setHomeCarouselPublication.mockResolvedValue({
      ...row,
      publishedSlides: [{ id, image, alt: draft.alt, href: null }],
    });
    await expect(
      publishAdminHomeCarousel(context, { expectedLockVersion: 1 }),
    ).resolves.toMatchObject({ publishedSlides: [{ image }] });
    repository.saveHomeCarouselDraft.mockClear();
    for (const variantUrl of [
      url.replace(id, "019a0170-0000-7000-8000-000000000002"),
      url.replace("assets.example.test", "other.example.test"),
    ]) {
      const invalid = {
        ...draft,
        image: {
          ...image,
          variants: [{ ...image.variants[0], url: variantUrl }, image.variants[1]],
        },
      };
      await expect(
        saveAdminHomeCarouselDraft(context, { expectedLockVersion: 1, items: [invalid] }),
      ).rejects.toMatchObject({ code: "HOME_CAROUSEL_IMAGE_INVALID" });
    }
    expect(repository.saveHomeCarouselDraft).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllEnvs();
  }
});

it.each([
  [null, "UNAUTHENTICATED"],
  ["USER", "FORBIDDEN"],
  ["REVIEWER", "FORBIDDEN"],
] as const)("CAROUSEL-001 %s의 관리 조회·저장은 DB 접근 전에 거절한다", async (role, code) => {
  const accountId = role ? "019a0170-0000-7000-8000-000000000001" : null;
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
