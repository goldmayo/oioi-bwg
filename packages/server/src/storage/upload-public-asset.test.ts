import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const clientOptions = vi.hoisted(() => vi.fn());
const send = vi.hoisted(() => vi.fn());

vi.mock("@aws-sdk/client-s3", () => ({
  S3Client: class {
    send = send;

    constructor(options: unknown) {
      clientOptions(options);
    }
  },
  PutObjectCommand: class {
    constructor(public input: unknown) {}
  },
}));

import {
  getPublicAssetBaseUrl,
  PublicAssetUploadRejected,
  uploadPublicAsset,
} from "./upload-public-asset";

beforeEach(() => {
  send.mockResolvedValue({});
  vi.stubEnv("R2_ENDPOINT", "https://account.r2.cloudflarestorage.com");
  vi.stubEnv("R2_BUCKET", "oioibawige-r2-staging");
  vi.stubEnv("R2_ACCESS_KEY_ID", "access-key");
  vi.stubEnv("R2_SECRET_ACCESS_KEY", "secret-key");
  vi.stubEnv("ASSETS_PUBLIC_BASE_URL", "https://assets.oioibawige.com/");
});

afterEach(() => {
  vi.unstubAllEnvs();
  clientOptions.mockReset();
  send.mockReset();
});

describe("uploadPublicAsset", () => {
  it("reads canonical base without upload credentials or storage IO", () => {
    vi.stubEnv("R2_ACCESS_KEY_ID", "");
    vi.stubEnv("R2_SECRET_ACCESS_KEY", "");
    expect(getPublicAssetBaseUrl()).toBe("https://assets.oioibawige.com");
    expect(clientOptions).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
  it("uploads through R2 and returns the custom-domain canonical URL", async () => {
    await expect(
      uploadPublicAsset({
        objectKey: "images/albums/image-id.webp",
        body: new Uint8Array([1]),
        contentType: "image/webp",
      }),
    ).resolves.toEqual({ url: "https://assets.oioibawige.com/images/albums/image-id.webp" });

    expect(clientOptions).toHaveBeenCalledWith({
      endpoint: "https://account.r2.cloudflarestorage.com/",
      region: "auto",
      maxAttempts: 1,
      credentials: {
        accessKeyId: "access-key",
        secretAccessKey: "secret-key",
      },
    });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        input: {
          Bucket: "oioibawige-r2-staging",
          Key: "images/albums/image-id.webp",
          Body: new Uint8Array([1]),
          ContentType: "image/webp",
          CacheControl: "public, max-age=31536000, immutable",
        },
      }),
    );
  });

  it.each([403, 408, 503, undefined])(
    "저장소 응답 %s에서 확실한 거절만 구별하고 원문을 숨긴다",
    async (status) => {
      send.mockRejectedValueOnce({ $metadata: { httpStatusCode: status }, message: "private" });
      const result = uploadPublicAsset({
        objectKey: "image.webp",
        body: new Uint8Array([1]),
        contentType: "image/webp",
      });
      if (status === 403) await expect(result).rejects.toBeInstanceOf(PublicAssetUploadRejected);
      else await expect(result).rejects.toThrow(/^PUBLIC_ASSET_UPLOAD_UNCONFIRMED$/);
      expect(send).toHaveBeenCalledOnce();
    },
  );

  it.each([
    ["R2_ENDPOINT", ""],
    ["R2_BUCKET", "   "],
    ["R2_ACCESS_KEY_ID", ""],
    ["R2_SECRET_ACCESS_KEY", ""],
    ["ASSETS_PUBLIC_BASE_URL", ""],
    ["ASSETS_PUBLIC_BASE_URL", "invalid-private-url"],
    ...["R2_ENDPOINT", "ASSETS_PUBLIC_BASE_URL"].flatMap((name) =>
      ["https://example.test/?", "https://example.test/#", "https://example.test/?#"].map<
        [string, string]
      >((value) => [name, value]),
    ),
  ])("rejects unusable %s before creating a client or uploading", async (name, value) => {
    vi.stubEnv(name, value);
    await expect(
      uploadPublicAsset({
        objectKey: "image.webp",
        body: new Uint8Array([1]),
        contentType: "image/webp",
      }),
    ).rejects.toThrow(new RegExp(`^${name} `));
    expect(clientOptions).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    ["  https://ASSETS.EXAMPLE.TEST:443/base/  ", "https://assets.example.test/base"],
    ["https://assets.example.test/base/../base///\t", "https://assets.example.test/base"],
    ["https://assets.example.test/base%3F%23/", "https://assets.example.test/base%3F%23"],
  ])("returns a canonical asset path for %s", async (value, baseUrl) => {
    vi.stubEnv("ASSETS_PUBLIC_BASE_URL", value);
    const { url } = await uploadPublicAsset({
      objectKey: "images/albums/example.webp",
      body: new Uint8Array([1]),
      contentType: "image/webp",
    });
    expect(url).toBe(`${baseUrl}/images/albums/example.webp`);
    expect(new URL(url).search).toBe("");
    expect(new URL(url).hash).toBe("");
  });
});
