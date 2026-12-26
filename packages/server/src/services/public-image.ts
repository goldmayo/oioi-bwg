import "server-only";

import sharp from "sharp";
import { z } from "zod";

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const formats = new Map<string, "avif" | "jpeg" | "png" | "webp">([
  ["image/avif", "avif"],
  ["image/jpeg", "jpeg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

const imageFile = z
  .instanceof(File, { error: "파일이 없습니다." })
  .refine((file) => file.size <= MAX_IMAGE_SIZE, "파일 크기는 5MB 이하여야 합니다.");

function invalidImage(message: string): never {
  throw new z.ZodError([{ code: "custom", path: [], message }]);
}

/** 원본의 표시 방향을 픽셀에 적용하고, 원본 메타데이터를 복사하지 않고 인코딩한다. */
export async function normalizePublicImage(input: unknown, output: "source" | "webp") {
  const file = imageFile.parse(input);
  const source = formats.get(file.type);
  if (!source) invalidImage("AVIF, JPEG, PNG, WebP 이미지만 업로드할 수 있습니다.");
  if (!file.size) invalidImage("빈 이미지는 업로드할 수 없습니다.");

  const bytes = Buffer.from(await file.arrayBuffer());
  const format = output === "source" ? source : output;
  try {
    const image = sharp(bytes, { limitInputPixels: 40_000_000, failOn: "warning" });
    const metadata = await image.metadata();
    const matches =
      source === "avif"
        ? metadata.format === "heif" && metadata.compression === "av1"
        : metadata.format === source;
    if (
      !matches ||
      (metadata.pages ?? 1) !== 1 ||
      !metadata.width ||
      !metadata.height ||
      metadata.width > 16384 ||
      metadata.height > 16384
    )
      throw new Error("Invalid image format");

    const oriented = image.rotate();
    const encoder = output === "webp" ? oriented.webp({ quality: 85 }) : oriented.toFormat(format);
    const { data, info } = await encoder.toBuffer({ resolveWithObject: true });
    if (data.length > MAX_IMAGE_SIZE) invalidImage("변환한 이미지 크기는 5MB 이하여야 합니다.");
    return {
      body: data,
      contentType: `image/${format}`,
      extension: format === "jpeg" ? "jpg" : format,
      width: info.width,
      height: info.height,
    };
  } catch (error) {
    if (error instanceof z.ZodError) throw error;
    invalidImage("이미지 파일의 형식과 내용을 확인해 주세요.");
  }
}
