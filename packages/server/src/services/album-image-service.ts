import "server-only";

import { consolePolicy } from "@oioi-bwg/authorization";

import { type RequestContext, requireUser } from "../auth/request-context";
import { AppError } from "../errors/app-error";
import { uploadPublicAsset } from "../storage/upload-public-asset";
import { normalizePublicImage } from "./public-image";

/** 앨범 표지의 입력 형식을 유지하고 새 공개 자산으로 저장한다. */
export async function uploadAlbumImage(ctx: RequestContext, rawFile: unknown) {
  requireUser(ctx);
  if (!consolePolicy.canManage(ctx.ability)) throw new AppError("FORBIDDEN");
  const { extension, body, contentType, width, variants } = await normalizePublicImage(
    rawFile,
    "album",
  );
  const id = crypto.randomUUID();
  const widths = variants.map((item) => item.width).join("-");
  const directory = `images/albums/v1/${id}/${widths}`;
  for (const variant of variants) {
    await uploadPublicAsset({
      objectKey: `${directory}/${variant.width}.webp`,
      body: variant.body,
      contentType: "image/webp",
    });
  }
  return uploadPublicAsset({
    objectKey: widths ? `${directory}/${width}.${extension}` : `images/albums/${id}.${extension}`,
    body,
    contentType,
  });
}
