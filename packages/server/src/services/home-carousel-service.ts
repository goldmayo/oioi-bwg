import "server-only";

import { homeCarouselPolicy } from "@oioi-bwg/authorization";
import {
  adminHomeCarouselSchema,
  publicHomeCarouselSchema,
  type AdminHomeCarousel,
  type SaveHomeCarouselDraft,
  type HomeCarouselVersionInput,
  type HomeCarouselImage,
} from "@oioi-bwg/contracts/home-carousel";

import { requireUser, type RequestContext } from "../auth/request-context";
import { getDatabase } from "../db";
import { createEntityId } from "../db/entity-id";
import { AppError } from "../errors/app-error";
import {
  findHomeCarousel,
  findPublishedHomeCarousel,
  saveHomeCarouselDraft,
  setHomeCarouselPublication,
} from "../repositories/home-carousel-repository";
import { getPublicAssetBaseUrl } from "../storage/upload-public-asset";

function requireCarouselAccess(
  ctx: RequestContext,
  permits: (ability: RequestContext["ability"]) => boolean,
) {
  requireUser(ctx);
  if (!permits(ctx.ability)) throw new AppError("FORBIDDEN");
}

function sameImage(original: HomeCarouselImage, next: HomeCarouselImage) {
  return (
    original.url === next.url && original.width === next.width && original.height === next.height
  );
}

function validateImages(items: { image: HomeCarouselImage }[]) {
  if (!items.length) return;
  const prefix = `${getPublicAssetBaseUrl()}/images/home-carousel/`;
  const objectName = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(?:avif|jpg|png|webp)$/;
  if (
    items.some(
      ({ image }) =>
        !image.url.startsWith(prefix) || !objectName.test(image.url.slice(prefix.length)),
    )
  )
    throw new AppError("HOME_CAROUSEL_IMAGE_INVALID");
}

function mapAdmin(row: Awaited<ReturnType<typeof findHomeCarousel>>): AdminHomeCarousel {
  const result = adminHomeCarouselSchema.safeParse({
    id: row?.id ?? null,
    lockVersion: row ? row.lockVersion : 0,
    draftSlides: row ? row.draftSlides : [],
    publishedSlides: row ? row.publishedSlides : [],
    updatedAt: row ? new Date(row.updatedAt).toISOString() : null,
    publishedAt: row?.publishedAt ? new Date(row.publishedAt).toISOString() : null,
  });
  if (!result.success)
    throw new Error("Stored home carousel contract violation", { cause: result.error });
  return result.data;
}

export async function getAdminHomeCarousel(ctx: RequestContext) {
  requireCarouselAccess(ctx, homeCarouselPolicy.canView);
  return mapAdmin(await findHomeCarousel(getDatabase()));
}

export async function getPublicHomeCarousel() {
  const row = await findPublishedHomeCarousel(getDatabase());
  const result = publicHomeCarouselSchema.safeParse(row ?? { items: [] });
  if (!result.success)
    throw new Error("Stored public home carousel contract violation", { cause: result.error });
  return result.data;
}

/** 입력 형태는 HTTP boundary에서 검증하며 ID 귀속과 asset 정책은 service가 검사한다. */
export async function saveAdminHomeCarouselDraft(
  ctx: RequestContext,
  input: SaveHomeCarouselDraft,
) {
  requireCarouselAccess(ctx, homeCarouselPolicy.canSaveDraft);
  const db = getDatabase();
  const current = mapAdmin(await findHomeCarousel(db));
  if (current.lockVersion !== input.expectedLockVersion)
    throw new AppError("HOME_CAROUSEL_CONFLICT");
  const images = new Map(current.draftSlides.map(({ id, image }) => [id, image]));
  const canReplace = homeCarouselPolicy.canReplaceDraftImage(ctx.ability);
  for (const { id, image } of input.items) {
    const original = id === undefined ? undefined : images.get(id);
    if (id !== undefined && !original) throw new AppError("HOME_CAROUSEL_ITEM_INVALID");
    // 항목 순서는 바꿀 수 있지만 이미지 추가·교체에는 업로드 권한도 필요하다.
    if (!canReplace && (!original || !sameImage(original, image))) throw new AppError("FORBIDDEN");
  }
  validateImages(input.items);
  const slides = input.items.map((item) => ({ ...item, id: item.id ?? createEntityId() }));
  const saved = await saveHomeCarouselDraft(db, input.expectedLockVersion, slides);
  if (!saved) throw new AppError("HOME_CAROUSEL_CONFLICT");
  return mapAdmin(saved);
}

export async function publishAdminHomeCarousel(
  ctx: RequestContext,
  input: HomeCarouselVersionInput,
) {
  requireCarouselAccess(ctx, homeCarouselPolicy.canPublish);
  const db = getDatabase();
  const current = mapAdmin(await findHomeCarousel(db));
  if (current.lockVersion !== input.expectedLockVersion)
    throw new AppError("HOME_CAROUSEL_CONFLICT");
  const included = current.draftSlides.filter((slide) => slide.isEnabled);
  validateImages(included);
  const slides = included.map(({ id, image, alt, href }) => ({ id, image, alt, href }));
  const saved = await setHomeCarouselPublication(db, input.expectedLockVersion, slides);
  if (!saved) throw new AppError("HOME_CAROUSEL_CONFLICT");
  return mapAdmin(saved);
}

export async function unpublishAdminHomeCarousel(
  ctx: RequestContext,
  input: HomeCarouselVersionInput,
) {
  requireCarouselAccess(ctx, homeCarouselPolicy.canUnpublish);
  const db = getDatabase();
  const current = mapAdmin(await findHomeCarousel(db));
  if (current.lockVersion !== input.expectedLockVersion)
    throw new AppError("HOME_CAROUSEL_CONFLICT");
  const saved = await setHomeCarouselPublication(db, input.expectedLockVersion, []);
  if (!saved) throw new AppError("HOME_CAROUSEL_CONFLICT");
  return mapAdmin(saved);
}
