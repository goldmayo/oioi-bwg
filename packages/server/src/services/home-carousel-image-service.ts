import "server-only";

import { homeCarouselPolicy } from "@oioi-bwg/authorization";
import { ZodError } from "zod";

import { requireUser, type RequestContext } from "../auth/request-context";
import { AppError } from "../errors/app-error";
import { storeConsoleImage } from "./console-image-storage";
import { normalizePublicImage } from "./public-image";

export async function uploadHomeCarouselImage(ctx: RequestContext, file: File) {
  requireUser(ctx);
  if (!homeCarouselPolicy.canUploadImage(ctx.ability)) throw new AppError("FORBIDDEN");
  const image = await normalizePublicImage(file, "webp").catch((error: unknown) => {
    if (error instanceof ZodError) throw new AppError("HOME_CAROUSEL_IMAGE_INVALID");
    throw error;
  });
  const { url } = await storeConsoleImage(ctx, "home", image);
  return { url, width: image.width, height: image.height };
}
