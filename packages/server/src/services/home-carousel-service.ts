import "server-only";

import { isDeepStrictEqual } from "node:util";
import { homeCarouselPolicy } from "@oioi-bwg/authorization";
import { entityIdSchema } from "@oioi-bwg/contracts/entity-id";
import {
  adminHomeCarouselSchema,
  publicHomeCarouselSchema,
  type AdminHomeCarousel,
  type HomeCarouselDraftSlide,
  type SaveHomeCarouselDraft,
  type HomeCarouselVersionInput,
  type HomeCarouselImage,
} from "@oioi-bwg/contracts/home-carousel";

import { auditAction } from "../audit/console-actions";
import type { ConsoleEvent } from "../audit/console-event";
import {
  requireUser,
  type AuthenticatedRequestContext,
  type RequestContext,
} from "../auth/request-context";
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
import { consoleAuditScope, recordConsoleAudit } from "./console-audit";

function requireCarouselAccess(
  ctx: RequestContext,
  permits: (ability: RequestContext["ability"]) => boolean,
): asserts ctx is AuthenticatedRequestContext {
  requireUser(ctx);
  if (!permits(ctx.ability)) throw new AppError("FORBIDDEN");
}

function sameImage(original: HomeCarouselImage, next: HomeCarouselImage) {
  return (
    original.url === next.url && original.width === next.width && original.height === next.height
  );
}

const objectName = /^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.(?:avif|jpg|png|webp)$/;

function assetId(image: HomeCarouselImage) {
  const filename = image.url.slice(image.url.lastIndexOf("/") + 1);
  return entityIdSchema.safeParse(objectName.exec(filename)?.[1]).data;
}

type DraftChanges = Extract<
  ConsoleEvent,
  { action: typeof auditAction.draftSaved }
>["details"]["changes"];

function draftChanges(previous: HomeCarouselDraftSlide[], next: HomeCarouselDraftSlide[]) {
  const changes: DraftChanges = [];
  const nextIds = new Set(next.map(({ id }) => id));
  const kept = previous.filter(({ id }) => nextIds.has(id));
  for (const { id } of previous) {
    if (!nextIds.has(id)) changes.push({ slideId: id, kind: "removed" });
  }
  // 추가·삭제로 배열 위치만 밀린 항목은 이동으로 세지 않는다.
  let position = 0;
  for (const slide of next) {
    const slideId = slide.id;
    const old = kept.find(({ id }) => id === slideId);
    if (!old) {
      changes.push({ slideId, kind: "added" });
      continue;
    }
    if (kept[position]?.id !== slideId) changes.push({ slideId, kind: "moved" });
    position++;
    let edited =
      old.name !== slide.name ||
      old.alt !== slide.alt ||
      old.href !== slide.href ||
      old.isEnabled !== slide.isEnabled;
    if (!sameImage(old.image, slide.image)) {
      const before = assetId(old.image);
      const after = assetId(slide.image);
      if (before && after && before !== after) {
        changes.push({ slideId, kind: "image", before, after });
      } else {
        // 동일 자산의 치수 변경과 ID를 확인할 수 없는 기존 키는 교체 ID를 추정하지 않는다.
        edited = true;
      }
    }
    if (edited) changes.push({ slideId, kind: "edited" });
  }
  return changes;
}

function validateImages(items: { image: HomeCarouselImage }[]) {
  if (!items.length) return;
  const prefix = `${getPublicAssetBaseUrl()}/images/home-carousel/`;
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
  const scope = consoleAuditScope(ctx);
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
  return db.transaction(async (tx) => {
    const saved = await saveHomeCarouselDraft(tx, input.expectedLockVersion, slides);
    if (!saved) throw new AppError("HOME_CAROUSEL_CONFLICT");
    const result = mapAdmin(saved);
    const changes = draftChanges(current.draftSlides, result.draftSlides);
    if (changes.length) {
      await recordConsoleAudit(tx, {
        ...scope,
        id: createEntityId(),
        action: auditAction.draftSaved,
        outcome: "success",
        details: { carouselId: saved.id, version: result.lockVersion, changes },
      });
    }
    return result;
  });
}

export async function publishAdminHomeCarousel(
  ctx: RequestContext,
  input: HomeCarouselVersionInput,
) {
  requireCarouselAccess(ctx, homeCarouselPolicy.canPublish);
  return changePublication(ctx, input, auditAction.carouselPublished);
}

export async function unpublishAdminHomeCarousel(
  ctx: RequestContext,
  input: HomeCarouselVersionInput,
) {
  requireCarouselAccess(ctx, homeCarouselPolicy.canUnpublish);
  return changePublication(ctx, input, auditAction.carouselHidden);
}

async function changePublication(
  ctx: AuthenticatedRequestContext,
  input: HomeCarouselVersionInput,
  action: typeof auditAction.carouselPublished | typeof auditAction.carouselHidden,
) {
  const scope = consoleAuditScope(ctx);
  const db = getDatabase();
  const current = mapAdmin(await findHomeCarousel(db));
  if (current.lockVersion !== input.expectedLockVersion)
    throw new AppError("HOME_CAROUSEL_CONFLICT");
  const included =
    action === auditAction.carouselPublished
      ? current.draftSlides.filter((slide) => slide.isEnabled)
      : [];
  validateImages(included);
  const slides = included.map(({ id, image, alt, href }) => ({ id, image, alt, href }));
  return db.transaction(async (tx) => {
    const saved = await setHomeCarouselPublication(tx, input.expectedLockVersion, slides);
    if (!saved) throw new AppError("HOME_CAROUSEL_CONFLICT");
    const result = mapAdmin(saved);
    if (!isDeepStrictEqual(current.publishedSlides, result.publishedSlides)) {
      const details = { carouselId: saved.id, version: result.lockVersion };
      await recordConsoleAudit(tx, {
        ...scope,
        id: createEntityId(),
        outcome: "success",
        ...(action === auditAction.carouselPublished
          ? { action, details: { ...details, publishedCount: result.publishedSlides.length } }
          : { action, details: { ...details, publishedCount: 0 as const } }),
      });
    }
    return result;
  });
}
