import "server-only";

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

/** 실제 디코딩 후 같은 구도의 WebP 파생본을 생성하고 완성된 묶음만 반환한다. */
export async function uploadHomeCarouselImage(ctx: RequestContext, file: File) {
  requireUser(ctx);
  if (ctx.ability.cannot("manage", "all")) throw new AppError("FORBIDDEN");
  if (!(file instanceof File) || !file.size || file.size > MAXIMUM || !formats[file.type])
    throw new AppError("HOME_CAROUSEL_IMAGE_INVALID");
  const bytes = Buffer.from(await file.arrayBuffer());
  const outputs: { data: Buffer; info: OutputInfo }[] = [];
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
    const largest = await image
      .clone()
      .rotate()
      .resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer({ resolveWithObject: true });
    let total = largest.data.length;
    if (total > MAXIMUM) throw new Error("Image output exceeds limit");
    // 원본에서 순차 변환해 재압축 손실과 동시 디코딩 메모리 증가를 피한다.
    for (const width of [480, 768, 1024, 1536]) {
      if (width >= largest.info.width) break;
      const output = await image
        .clone()
        .rotate()
        .resize({ width, withoutEnlargement: true })
        .webp({ quality: 85 })
        .toBuffer({ resolveWithObject: true });
      total += output.data.length;
      if (total > MAXIMUM) throw new Error("Image outputs exceed limit");
      outputs.push(output);
    }
    outputs.push(largest);
  } catch {
    throw new AppError("HOME_CAROUSEL_IMAGE_INVALID");
  }
  const id = createEntityId();
  const variants = [];
  for (const [index, output] of outputs.entries()) {
    const suffix = index === outputs.length - 1 ? "" : `-w${output.info.width}`;
    const { url } = await uploadPublicAsset({
      objectKey: `images/home-carousel/${id}${suffix}.webp`,
      body: output.data,
      contentType: "image/webp",
    });
    variants.push({ url, width: output.info.width, height: output.info.height });
  }
  return { ...variants[variants.length - 1]!, variants };
}
