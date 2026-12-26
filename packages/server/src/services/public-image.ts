import "server-only";

import sharp, { type OutputInfo, type Sharp } from "sharp";
import { z } from "zod";

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const COVER_MAX_EDGE = 1536;
const COVER_WIDTHS = [96, 192, 384, 768] as const;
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

async function encodeVariants(image: Sharp, primary: OutputInfo) {
  const variants = [];
  let size = primary.size;
  // 원본에서 하나씩 만들어 재압축 손실과 동시 디코딩 부하를 피한다.
  for (const width of COVER_WIDTHS) {
    if (width >= primary.width) break;
    const { data, info } = await image
      .clone()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer({ resolveWithObject: true });
    size += data.length;
    if (size > MAX_IMAGE_SIZE) invalidImage("변환한 이미지 크기는 5MB 이하여야 합니다.");
    variants.push({ width: info.width, body: data });
  }
  return variants;
}

/** 원본의 표시 방향을 픽셀에 적용하고, 원본 메타데이터를 복사하지 않고 인코딩한다. */
export async function normalizePublicImage(input: unknown, output: "album" | "webp") {
  const file = imageFile.parse(input);
  const source = formats.get(file.type);
  if (!source) invalidImage("AVIF, JPEG, PNG, WebP 이미지만 업로드할 수 있습니다.");
  if (!file.size) invalidImage("빈 이미지는 업로드할 수 없습니다.");

  const bytes = Buffer.from(await file.arrayBuffer());
  const format = output === "album" ? source : output;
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
    const encoder =
      output === "album"
        ? oriented
            .clone()
            .resize(COVER_MAX_EDGE, COVER_MAX_EDGE, { fit: "inside", withoutEnlargement: true })
            .toFormat(format)
        : oriented.webp({ quality: 85 });
    const { data, info } = await encoder.toBuffer({ resolveWithObject: true });
    if (data.length > MAX_IMAGE_SIZE) invalidImage("변환한 이미지 크기는 5MB 이하여야 합니다.");
    return {
      variants: output === "album" ? await encodeVariants(oriented, info) : [],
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
