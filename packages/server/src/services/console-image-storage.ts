import "server-only";

import { auditAction } from "../audit/console-actions";
import type { ConsoleEvent } from "../audit/console-event";
import type { AuthenticatedRequestContext } from "../auth/request-context";
import { getDatabase } from "../db";
import { createEntityId } from "../db/entity-id";
import { findImageStorageOutcome } from "../repositories/console-audit-repository";
import { PublicAssetUploadRejected, uploadPublicAsset } from "../storage/upload-public-asset";
import { consoleAuditScope, recordConsoleAudit } from "./console-audit";
import type { normalizePublicImage } from "./public-image";

type Image = Awaited<ReturnType<typeof normalizePublicImage>>;
type Result = Extract<ConsoleEvent, { action: typeof auditAction.imageStored }>;

async function recordStorageResult(event: Result) {
  const db = getDatabase();
  try {
    await db.transaction((tx) => recordConsoleAudit(tx, event));
  } catch {
    // 커밋 응답 유실과 롤백을 구분한다. 이미 확인한 결과만 같은 ID로 한 번 복구한다.
    await db
      .transaction(async (tx) => {
        const saved = await findImageStorageOutcome(tx, event.details.requestId);
        if (saved === event.outcome) return;
        if (saved !== undefined) throw new Error("CONSOLE_IMAGE_RESULT_CONFLICT");
        await recordConsoleAudit(tx, event);
      })
      .catch(() => {
        throw new Error("CONSOLE_IMAGE_RESULT_UNCONFIRMED");
      });
  }
}

/** 파생본을 모두 저장한 뒤에만 기본 파일을 발행한다. 이미 저장한 파일은 롤백되지 않는다. */
async function uploadImageFiles(kind: "album" | "home", assetId: string, image: Image) {
  const folder = kind === "album" ? "albums" : "home-carousel";
  const ext = image.format === "jpeg" ? "jpg" : image.format;
  let objectKey = `images/${folder}/${assetId}.${ext}`;
  if (image.variants.length) {
    const widths = image.variants.map(({ width }) => width).join("-");
    const directory = `images/albums/v1/${assetId}/${widths}`;
    for (const variant of image.variants) {
      await uploadPublicAsset({
        objectKey: `${directory}/${variant.width}.webp`,
        body: variant.body,
        contentType: "image/webp",
      });
    }
    objectKey = `${directory}/${image.width}.${ext}`;
  }
  return uploadPublicAsset({ objectKey, body: image.body, contentType: `image/${image.format}` });
}

/** 인가와 인코딩을 마친 한 자산에 요청 하나와 확인된 결과 하나만 남긴다. */
export async function storeConsoleImage(
  ctx: AuthenticatedRequestContext,
  kind: "album" | "home",
  image: Image,
) {
  const scope = consoleAuditScope(ctx);
  const requestId = createEntityId();
  const bytes = image.variants.reduce((sum, file) => sum + file.body.length, image.body.length);
  const details =
    kind === "album"
      ? ({ kind, assetId: crypto.randomUUID(), format: image.format, bytes } as const)
      : ({ kind, assetId: createEntityId(), format: "webp", bytes } as const);
  if (kind === "home" && (image.format !== "webp" || image.variants.length))
    throw new Error("CONSOLE_IMAGE_FORMAT_INVALID");
  await getDatabase().transaction((tx) =>
    recordConsoleAudit(tx, {
      ...scope,
      id: requestId,
      action: auditAction.imageRequested,
      outcome: "requested",
      details,
    }),
  );
  const result = {
    ...scope,
    id: createEntityId(),
    action: auditAction.imageStored,
    details: { requestId },
  } as const;
  const asset = await uploadImageFiles(kind, details.assetId, image).catch(
    async (error: unknown) => {
      if (error instanceof PublicAssetUploadRejected)
        await recordStorageResult({ ...result, outcome: "failed" });
      throw error;
    },
  );
  await recordStorageResult({ ...result, outcome: "success" });
  return asset;
}
