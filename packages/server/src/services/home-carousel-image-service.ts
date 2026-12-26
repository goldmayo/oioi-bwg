import "server-only";

import { homeCarouselPolicy } from "@oioi-bwg/authorization";
import { ZodError } from "zod";

import { requireUser, type RequestContext } from "../auth/request-context";
import { createEntityId } from "../db/entity-id";
import { AppError } from "../errors/app-error";
import { uploadPublicAsset } from "../storage/upload-public-asset";
import { normalizePublicImage } from "./public-image";

export async function uploadHomeCarouselImage(ctx: RequestContext, file: File) {
  requireUser(ctx);
  if (!homeCarouselPolicy.canUploadImage(ctx.ability)) throw new AppError("FORBIDDEN");
  const { body, contentType, width, height } = await normalizePublicImage(file, "webp").catch(
    (error: unknown) => {
      if (error instanceof ZodError) throw new AppError("HOME_CAROUSEL_IMAGE_INVALID");
      throw error;
    },
  );
  const { url } = await uploadPublicAsset({
    objectKey: `images/home-carousel/${createEntityId()}.webp`,
    body,
    contentType,
  });
  return { url, width, height };
}
