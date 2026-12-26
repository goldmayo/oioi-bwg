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
  const { extension, body, contentType } = await normalizePublicImage(rawFile, "source");
  return uploadPublicAsset({
    objectKey: `images/albums/${crypto.randomUUID()}.${extension}`,
    body,
    contentType,
  });
}
