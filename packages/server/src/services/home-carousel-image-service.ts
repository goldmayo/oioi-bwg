import "server-only";

import { homeCarouselPolicy } from "@oioi-bwg/authorization";
import sharp, { type OutputInfo } from "sharp";

import { requireUser, type RequestContext } from "../auth/request-context";
import { createEntityId } from "../db/entity-id";
import { AppError } from "../errors/app-error";
import { uploadPublicAsset } from "../storage/upload-public-asset";

const MAXIMUM = 5 * 1024 * 1024;
const formats: Record<string, string> = {
  "image/avif": "heif",
  "image/jpeg": "jpeg",
  "image/png": "png",
  "image/webp": "webp",
};

/** 실제 디코딩 후 metadata를 제거한 단일 WebP만 immutable public asset으로 저장한다. */
export async function uploadHomeCarouselImage(ctx: RequestContext, file: File) {
  requireUser(ctx);
  if (!homeCarouselPolicy.canUploadImage(ctx.ability)) throw new AppError("FORBIDDEN");
  if (!(file instanceof File) || !file.size || file.size > MAXIMUM || !formats[file.type])
    throw new AppError("HOME_CAROUSEL_IMAGE_INVALID");
  const bytes = Buffer.from(await file.arrayBuffer());
  let output: { data: Buffer; info: OutputInfo };
  try {
    const image = sharp(bytes, { limitInputPixels: 40_000_000, failOn: "warning" });
    const metadata = await image.metadata();
    if (
      metadata.format !== formats[file.type] ||
      (metadata.pages ?? 1) !== 1 ||
      !metadata.width ||
      !metadata.height ||
      metadata.width > 16384 ||
      metadata.height > 16384 ||
      (metadata.format === "heif" && metadata.compression !== "av1")
    )
      throw new Error("Invalid image format");
    output = await image.rotate().webp({ quality: 85 }).toBuffer({ resolveWithObject: true });
    if (output.data.length > MAXIMUM) throw new Error("Image output exceeds limit");
  } catch {
    throw new AppError("HOME_CAROUSEL_IMAGE_INVALID");
  }
  const { url } = await uploadPublicAsset({
    objectKey: `images/home-carousel/${createEntityId()}.webp`,
    body: output.data,
    contentType: "image/webp",
  });
  return { url, width: output.info.width, height: output.info.height };
}
