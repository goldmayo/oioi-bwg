import "server-only";

import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

export class PublicAssetUploadRejected extends Error {}

function requiredEnvironment(name: string) {
  const value = process.env[name];
  if (!value?.trim()) throw new PublicAssetUploadRejected(`${name} is required`);
  return value;
}

function requiredHttpsUrl(name: string) {
  const value = requiredEnvironment(name);
  try {
    const url = new URL(value);
    // search/hash는 빈 구분자를 드러내지 않으므로 정규화한 URL 전체에서 거절한다.
    if (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.href.includes("?") &&
      !url.href.includes("#")
    )
      return url.href;
  } catch {
    // URL parser 오류에는 입력이 포함될 수 있으므로 설정 이름만 노출한다.
  }
  throw new PublicAssetUploadRejected(
    `${name} must be an HTTPS URL without credentials, query or fragment`,
  );
}

/** URL 정책 검증은 업로드 credential 없이도 같은 canonical base를 사용한다. */
export function getPublicAssetBaseUrl() {
  return requiredHttpsUrl("ASSETS_PUBLIC_BASE_URL").replace(/\/+$/, "");
}

/** readiness와 업로드가 같은 입력을 검사하며 외부 요청이나 SDK client를 만들지 않는다. */
export function getPublicAssetConfig() {
  return {
    endpoint: requiredHttpsUrl("R2_ENDPOINT"),
    bucket: requiredEnvironment("R2_BUCKET"),
    accessKeyId: requiredEnvironment("R2_ACCESS_KEY_ID"),
    secretAccessKey: requiredEnvironment("R2_SECRET_ACCESS_KEY"),
    publicBaseUrl: getPublicAssetBaseUrl(),
  };
}

/** R2에 public asset을 저장하고 custom domain 기반 canonical URL을 반환한다. */
export async function uploadPublicAsset({
  objectKey,
  body,
  contentType,
}: {
  objectKey: string;
  body: Uint8Array;
  contentType: string;
}) {
  const config = getPublicAssetConfig();
  const client = new S3Client({
    endpoint: config.endpoint,
    region: "auto",
    maxAttempts: 1,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
  });
  try {
    await client.send(
      new PutObjectCommand({
        Bucket: config.bucket,
        Key: objectKey,
        Body: body,
        ContentType: contentType,
        CacheControl: "public, max-age=31536000, immutable",
      }),
    );
  } catch (error) {
    const status = (error as { $metadata?: { httpStatusCode?: number } } | null)?.$metadata
      ?.httpStatusCode;
    if (typeof status === "number" && status >= 400 && status < 500 && status !== 408)
      throw new PublicAssetUploadRejected("PUBLIC_ASSET_REJECTED");
    throw new Error("PUBLIC_ASSET_UPLOAD_UNCONFIRMED");
  }

  return { url: `${config.publicBaseUrl}/${objectKey}` };
}
