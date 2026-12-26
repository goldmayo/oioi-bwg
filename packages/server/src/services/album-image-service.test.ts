import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AccountRole } from "../db/schema";
import { AppError } from "../errors/app-error";

const uploadPublicAsset = vi.hoisted(() => vi.fn());

vi.mock("../storage/upload-public-asset", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../storage/upload-public-asset")>()),
  uploadPublicAsset,
}));
vi.mock("../db", () => ({
  getDatabase: () => ({ transaction: (run: () => Promise<void>) => run() }),
}));
vi.mock("./console-audit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./console-audit")>()),
  recordConsoleAudit: vi.fn(),
}));

import { buildAbility } from "../auth/ability";
import type { RequestContext } from "../auth/request-context";

import { uploadAlbumImage } from "./album-image-service";

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

function requestContext(role: AccountRole | null): RequestContext {
  const accountId = role ? "42" : null;
  return {
    user: accountId ? { id: accountId } : null,
    organizationId: null,
    ability: buildAbility({ accountId, role }),
  } as RequestContext;
}

function imageFile(type: string, size = 1) {
  return new File([new Uint8Array(size)], "album-image", { type });
}

const url = "https://assets.example.test/images/albums/image-id.webp";
beforeEach(() => {
  vi.clearAllMocks();
  uploadPublicAsset.mockResolvedValue({ url });
});

function fixture() {
  return sharp({ create: { width: 12, height: 8, channels: 3, background: "#224466" } });
}

function upload(bytes: Buffer, type: string) {
  const file = new File([new Uint8Array(bytes)], "album", { type });
  return uploadAlbumImage(requestContext("ADMIN"), file);
}

describe("uploadAlbumImage authorization", () => {
  it.each([
    ["guest", null, "UNAUTHENTICATED"],
    ["USER", "USER", "FORBIDDEN"],
    ["REVIEWER", "REVIEWER", "FORBIDDEN"],
  ] as const)("rejects %s before validating or uploading the file", async (_label, role, code) => {
    const context = requestContext(role);

    await expect(uploadAlbumImage(context, null)).rejects.toEqual(new AppError(code));
    const file = imageFile("image/webp");
    const read = vi.spyOn(file, "arrayBuffer");
    await expect(uploadAlbumImage(context, file)).rejects.toEqual(new AppError(code));
    expect(read).not.toHaveBeenCalled();
    expect(uploadPublicAsset).not.toHaveBeenCalled();
  });
});

describe("uploadAlbumImage validation", () => {
  it.each([
    ["missing file", null, "파일이 없습니다."],
    ["string entry", "not-a-file", "파일이 없습니다."],
    [
      "oversized file",
      imageFile("image/webp", MAX_IMAGE_SIZE + 1),
      "파일 크기는 5MB 이하여야 합니다.",
    ],
    [
      "unsupported MIME",
      imageFile("image/gif"),
      "AVIF, JPEG, PNG, WebP 이미지만 업로드할 수 있습니다.",
    ],
  ])("rejects %s before storage", async (_label, rawFile, message) => {
    await expect(uploadAlbumImage(requestContext("ADMIN"), rawFile)).rejects.toThrow(message);
    expect(uploadPublicAsset).not.toHaveBeenCalled();
  });

  it.each(["avif", "jpeg", "png", "webp"] as const)(
    "%s 표지의 형식과 표시 방향을 유지하고 부가 정보를 제거한다",
    async (format) => {
      const marker = "synthetic-artist";
      const bytes = await fixture()
        .withMetadata({ orientation: 6 })
        .withExifMerge({ IFD0: { Artist: marker } })
        .withXmp('<x:xmpmeta xmlns:x="adobe:ns:meta/">synthetic-xmp</x:xmpmeta>')
        .toFormat(format)
        .toBuffer();
      const original = await sharp(bytes).metadata();
      expect(original.exif?.includes(marker)).toBe(true);
      expect(original.xmpAsString).toContain("synthetic-xmp");
      const contentType = `image/${format}`;
      await expect(upload(bytes, contentType)).resolves.toEqual({ url });
      expect(uploadPublicAsset).toHaveBeenCalledTimes(1);
      const saved = uploadPublicAsset.mock.calls[0]![0];
      const extension = format === "jpeg" ? "jpg" : format;
      expect(saved.objectKey).toMatch(new RegExp(`^images/albums/[0-9a-f-]{36}\\.${extension}$`));
      expect(saved.contentType).toBe(contentType);
      const metadata = await sharp(saved.body).metadata();
      expect(metadata.format).toBe(original.format);
      if (format === "avif") expect(metadata.compression).toBe("av1");
      expect([metadata.width, metadata.height]).toEqual([8, 12]);
      expect(metadata.orientation).toBeUndefined();
      expect(metadata.exif).toBeUndefined();
      expect(metadata.xmp).toBeUndefined();
      expect(metadata.iptc).toBeUndefined();
      expect(Buffer.from(saved.body).includes(marker)).toBe(false);
    },
  );

  it("빈 파일·형식 불일치·손상·치수 초과는 업로드하지 않는다", async () => {
    const png = await fixture().png().toBuffer();
    const wide = await sharp({
      create: { width: 16385, height: 1, channels: 3, background: "red" },
    })
      .png()
      .toBuffer();
    for (const bytes of [Buffer.alloc(0), png.subarray(0, 40), wide]) {
      await expect(upload(bytes, "image/png")).rejects.toThrow("이미지");
    }
    await expect(upload(png, "image/jpeg")).rejects.toThrow("이미지");
    expect(uploadPublicAsset).not.toHaveBeenCalled();
  });

  it("여러 프레임을 첫 장으로 축소해 저장하지 않는다", async () => {
    const frames = Buffer.concat([Buffer.alloc(64), Buffer.alloc(64, 255)]);
    const bytes = await sharp(frames, {
      raw: { width: 8, height: 16, pageHeight: 8, channels: 1 },
    })
      .webp({ delay: [100, 100] })
      .toBuffer();
    expect((await sharp(bytes).metadata()).pages).toBe(2);
    await expect(upload(bytes, "image/webp")).rejects.toThrow("이미지");
    expect(uploadPublicAsset).not.toHaveBeenCalled();
  });

  it("5 MiB 경계의 입력도 새로 인코딩한 이미지로만 저장한다", async () => {
    const padded = Buffer.alloc(MAX_IMAGE_SIZE);
    (await fixture().png().toBuffer()).copy(padded);
    await upload(padded, "image/png");
    expect(uploadPublicAsset.mock.calls[0]![0].body.length).toBeLessThan(MAX_IMAGE_SIZE);
  });

  it("저장소의 실패를 이미지 검증 오류로 바꾸지 않는다", async () => {
    const error = new Error("storage unavailable");
    uploadPublicAsset.mockRejectedValueOnce(error);
    await expect(upload(await fixture().png().toBuffer(), "image/png")).rejects.toBe(error);
  });

  it("방향을 보정한 같은 구도의 파생본과 기본 표지를 실제 폭으로 저장한다", async () => {
    const bytes = await sharp({
      create: { width: 1000, height: 2000, channels: 3, background: "#224466" },
    })
      .withMetadata({ orientation: 6 })
      .withXmp('<x:xmpmeta xmlns:x="adobe:ns:meta/">synthetic-xmp</x:xmpmeta>')
      .jpeg()
      .toBuffer();
    uploadPublicAsset.mockImplementation(async ({ objectKey }) => ({ url: "/" + objectKey }));
    const result = await upload(bytes, "image/jpeg");
    expect(result.url).toMatch(/^\/images\/albums\/v1\/[0-9a-f-]{36}\/96-192-384-768\/1536\.jpg$/);
    const directory = result.url.slice(1, result.url.lastIndexOf("/"));
    const files = uploadPublicAsset.mock.calls.map(([asset]) => asset);
    expect(files).toHaveLength(5);
    for (const [index, width] of [96, 192, 384, 768, 1536].entries()) {
      const { objectKey, body, contentType } = files[index];
      const metadata = await sharp(body).metadata();
      expect(objectKey).toBe(`${directory}/${width}.${index === 4 ? "jpg" : "webp"}`);
      expect(contentType).toBe(index === 4 ? "image/jpeg" : "image/webp");
      expect(metadata.format).toBe(contentType.split("/")[1]);
      expect([metadata.width, metadata.height]).toEqual([width, width / 2]);
      expect(metadata.exif).toBeUndefined();
      expect(metadata.xmp).toBeUndefined();
    }
  });

  it("작은 표지는 확대하거나 같은 폭의 파생본을 만들지 않는다", async () => {
    const bytes = await fixture().resize(192, 288, { fit: "fill" }).webp().toBuffer();
    await upload(bytes, "image/webp");
    expect(uploadPublicAsset.mock.calls.map(([file]) => file.objectKey)).toEqual([
      expect.stringMatching(/\/96\/96.webp$/),
      expect.stringMatching(/\/96\/192.webp$/),
    ]);
  });

  it("파생본을 합쳐 5 MiB를 넘으면 저장을 시작하지 않는다", async () => {
    const width = 1300;
    const bytes = await sharp(randomBytes(width * width * 3), {
      raw: { width, height: width, channels: 3 },
    })
      .png()
      .toBuffer();
    expect(bytes.length).toBeLessThan(MAX_IMAGE_SIZE);
    await expect(upload(bytes, "image/png")).rejects.toThrow("변환한 이미지 크기");
    expect(uploadPublicAsset).not.toHaveBeenCalled();
  });

  it("파생본 저장 실패 시 기본 URL을 발행하지 않는다", async () => {
    uploadPublicAsset
      .mockResolvedValueOnce({ url })
      .mockRejectedValueOnce(new Error("storage unavailable"));
    await expect(upload(await fixture().resize(512).png().toBuffer(), "image/png")).rejects.toThrow(
      "storage unavailable",
    );
    expect(uploadPublicAsset).toHaveBeenCalledTimes(2);
  });
});
