import sharp from "sharp";
import { beforeEach, expect, it, vi } from "vitest";
import { buildAbility } from "../auth/ability";

const upload = vi.hoisted(() => vi.fn());
vi.mock("../storage/upload-public-asset", () => ({ uploadPublicAsset: upload }));
import { uploadHomeCarouselImage } from "./home-carousel-image-service";

const id = "019a0170-0000-7000-8000-000000000001";
const admin = { user: { id }, ability: buildAbility({ accountId: id, role: "ADMIN" }) };
beforeEach(() => {
  vi.clearAllMocks();
  upload.mockImplementation(async ({ objectKey }: { objectKey: string }) => ({
    url: `https://assets.example.test/${objectKey}`,
  }));
});
it.each(["png", "jpeg", "webp", "avif"] as const)(
  "실제 %s를 디코딩하고 크기·metadata가 정규화된 WebP를 업로드한다",
  async (format) => {
    const bytes = await sharp({
      create: { width: 80, height: 30, channels: 3, background: "#204050" },
    })
      .toFormat(format)
      .toBuffer();
    const file = new File([new Uint8Array(bytes)], "banner", { type: `image/${format}` });
    const image = await uploadHomeCarouselImage(admin, file);
    expect(image).toEqual({
      url: expect.any(String),
      width: 80,
      height: 30,
      variants: [{ url: image.url, width: 80, height: 30 }],
    });
    expect(upload).toHaveBeenCalledOnce();
    const input = upload.mock.calls[0]![0];
    expect(input.objectKey).toMatch(/^images\/home-carousel\/[0-9a-f-]+\.webp$/);
    expect(input.contentType).toBe("image/webp");
    expect((await sharp(input.body).metadata()).format).toBe("webp");
  },
);
it("원본에서 최대 2048px까지 순차 생성하고 실제 치수와 같은 UUID의 URL을 반환한다", async () => {
  const bytes = await sharp({
    create: { width: 3000, height: 1125, channels: 3, background: "#204050" },
  })
    .png()
    .toBuffer();
  const image = await uploadHomeCarouselImage(
    admin,
    new File([new Uint8Array(bytes)], "banner.png", { type: "image/png" }),
  );
  expect(image.variants.map(({ width, height }) => [width, height])).toEqual([
    [480, 180],
    [768, 288],
    [1024, 384],
    [1536, 576],
    [2048, 768],
  ]);
  const stem = image.url.slice(0, -5);
  expect(image.variants.map(({ url }) => url)).toEqual(
    [480, 768, 1024, 1536].map((width) => `${stem}-w${width}.webp`).concat(image.url),
  );
  for (const [index, [input]] of upload.mock.calls.entries()) {
    const metadata = await sharp(input.body).metadata();
    expect([metadata.width, metadata.height]).toEqual([
      image.variants[index].width,
      image.variants[index].height,
    ]);
    expect(metadata.exif).toBeUndefined();
  }
}, 15000);
it("EXIF 방향을 적용하고 작은 원본을 확대하지 않으며 저장 실패 시 묶음을 반환하지 않는다", async () => {
  const bytes = await sharp({
    create: { width: 1200, height: 600, channels: 3, background: "black" },
  })
    .withMetadata({ orientation: 6 })
    .jpeg()
    .toBuffer();
  const file = new File([new Uint8Array(bytes)], "portrait.jpg", { type: "image/jpeg" });
  const image = await uploadHomeCarouselImage(admin, file);
  expect(image.variants.map(({ width, height }) => [width, height])).toEqual([
    [480, 960],
    [600, 1200],
  ]);
  upload.mockClear();
  upload.mockRejectedValueOnce(new Error("storage unavailable"));
  await expect(uploadHomeCarouselImage(admin, file)).rejects.toThrow("storage unavailable");
  expect(upload).toHaveBeenCalledOnce();
});
it("형식 위조·손상·빈 파일·용량 초과는 storage 호출 전에 거절한다", async () => {
  const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: "black" } })
    .png()
    .toBuffer();
  for (const file of [
    new File(["<svg></svg>"], "x.png", { type: "image/png" }),
    new File([new Uint8Array(png)], "x.jpg", { type: "image/jpeg" }),
    new File([new Uint8Array(png.subarray(0, 40))], "x.png", { type: "image/png" }),
    new File([], "x.png", { type: "image/png" }),
    new File([new Uint8Array(5 * 1024 * 1024 + 1)], "x.png", { type: "image/png" }),
  ])
    await expect(uploadHomeCarouselImage(admin, file)).rejects.toMatchObject({
      code: "HOME_CAROUSEL_IMAGE_INVALID",
    });
  expect(upload).not.toHaveBeenCalled();
});
it("입력은 허용 크기여도 파생본 합계가 5MiB를 넘으면 저장 전에 거절한다", async () => {
  const pixels = Buffer.alloc(2048 * 2048 * 3);
  let seed = 17;
  for (let index = 0; index < pixels.length; index++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    pixels[index] = seed >>> 24;
  }
  const bytes = await sharp(pixels, { raw: { width: 2048, height: 2048, channels: 3 } })
    .jpeg({ quality: 95 })
    .toBuffer();
  expect(bytes.length).toBeLessThan(5 * 1024 * 1024);
  await expect(
    uploadHomeCarouselImage(
      admin,
      new File([new Uint8Array(bytes)], "noise.jpg", { type: "image/jpeg" }),
    ),
  ).rejects.toMatchObject({ code: "HOME_CAROUSEL_IMAGE_INVALID" });
  expect(upload).not.toHaveBeenCalled();
}, 15000);
it("비관리자는 이미지 byte를 읽기 전에 거절한다", async () => {
  const file = new File(["x"], "x.png", { type: "image/png" });
  const read = vi.spyOn(file, "arrayBuffer");
  const guest = { user: null, ability: buildAbility({ accountId: null, role: null }) };
  await expect(uploadHomeCarouselImage(guest, file)).rejects.toMatchObject({
    code: "UNAUTHENTICATED",
  });
  expect(read).not.toHaveBeenCalled();
  expect(upload).not.toHaveBeenCalled();
});
