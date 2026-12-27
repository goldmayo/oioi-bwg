import sharp from "sharp";
import { beforeEach, expect, it, vi } from "vitest";
import { auditAction } from "../audit/console-actions";
import { buildAbility } from "../auth/ability";
import { buildDelegatedConsoleAbility } from "../auth/console-ability";

const upload = vi.hoisted(() => vi.fn());
vi.mock("../storage/upload-public-asset", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../storage/upload-public-asset")>()),
  uploadPublicAsset: upload,
}));
vi.mock("../db", () => ({
  getDatabase: () => ({ transaction: (run: () => Promise<void>) => run() }),
}));
vi.mock("./console-audit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./console-audit")>()),
  recordConsoleAudit: vi.fn(),
}));
vi.mock("../repositories/console-audit-repository", () => ({ findImageStorageOutcome: vi.fn() }));
import { findImageStorageOutcome } from "../repositories/console-audit-repository";
import { PublicAssetUploadRejected } from "../storage/upload-public-asset";
import { recordConsoleAudit } from "./console-audit";
import { uploadHomeCarouselImage } from "./home-carousel-image-service";

const id = "019a0170-0000-7000-8000-000000000001";
const admin = {
  user: { id },
  organizationId: null,
  ability: buildAbility({ accountId: id, role: "ADMIN" }),
};
beforeEach(() => {
  vi.resetAllMocks();
  upload.mockResolvedValue({ url: "https://assets.example.test/image.webp" });
});
it.each(["png", "jpeg", "webp", "avif"] as const)(
  "실제 %s를 디코딩하고 크기·metadata가 정규화된 WebP를 업로드한다",
  async (format) => {
    const bytes = await sharp({
      create: { width: 80, height: 30, channels: 3, background: "#204050" },
    })
      .withExif({ IFD0: { Artist: "synthetic-artist" } })
      .toFormat(format)
      .toBuffer();
    const file = new File([new Uint8Array(bytes)], "banner", { type: `image/${format}` });
    await expect(uploadHomeCarouselImage(admin, file)).resolves.toEqual({
      url: "https://assets.example.test/image.webp",
      width: 80,
      height: 30,
    });
    expect(upload).toHaveBeenCalledOnce();
    const input = upload.mock.calls[0]![0];
    expect(input.objectKey).toMatch(/^images\/home-carousel\/[0-9a-f-]+\.webp$/);
    expect(input.contentType).toBe("image/webp");
    const metadata = await sharp(input.body).metadata();
    expect(metadata.format).toBe("webp");
    expect(metadata.exif).toBeUndefined();
  },
);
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
it("초안 편집 권한과 이미지 업로드 권한을 구분한다", async () => {
  const png = await sharp({ create: { width: 2, height: 2, channels: 3, background: "black" } })
    .png()
    .toBuffer();
  const file = new File([new Uint8Array(png)], "x.png", { type: "image/png" });
  const read = vi.spyOn(file, "arrayBuffer");
  const editor = buildDelegatedConsoleAbility({ HomeCarousel: ["read", "update"] });
  await expect(
    uploadHomeCarouselImage({ user: { id }, ability: editor }, file),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(read).not.toHaveBeenCalled();
  const uploader = buildDelegatedConsoleAbility({ HomeCarousel: ["read", "upload"] });
  await expect(
    uploadHomeCarouselImage({ user: { id }, organizationId: null, ability: uploader }, file),
  ).resolves.toMatchObject({ width: 2, height: 2 });
  expect(read).toHaveBeenCalledOnce();
  expect(upload).toHaveBeenCalledOnce();
});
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

async function banner() {
  const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: "black" } })
    .png()
    .toBuffer();
  return new File([new Uint8Array(png)], "banner.png", { type: "image/png" });
}

it.each([
  ["명시적 거절", new PublicAssetUploadRejected(), ["requested", "failed"]],
  ["응답 유실", new Error("PUBLIC_ASSET_UPLOAD_UNCONFIRMED"), ["requested"]],
] as const)(
  "홈 이미지 %s 시 외부 저장을 반복하지 않고 확정된 거절만 기록한다",
  async (_scenario, error, expected) => {
    upload.mockRejectedValueOnce(error);
    await expect(uploadHomeCarouselImage(admin, await banner())).rejects.toBe(error);
    expect(upload).toHaveBeenCalledOnce();
    const events = vi.mocked(recordConsoleAudit).mock.calls.map(([, event]) => event.outcome);
    expect(events).toEqual(expected);
  },
);

it.each([
  ["커밋 응답 유실", "success", 2],
  ["기존 거절 기록과 충돌", "failed", 2],
  ["결과 기록 지속 실패", undefined, 3],
] as const)(
  "홈 이미지 저장 후 %s 시 감사 결과만 대조하고 파일은 다시 올리지 않는다",
  async (_scenario, saved, writes) => {
    const audit = vi.mocked(recordConsoleAudit);
    audit.mockImplementation(async (_tx, event) => {
      if (event.action === auditAction.imageStored)
        throw new Error("storage result write interrupted");
    });
    // 결과 행이 없으면 초기화한 조회 모의 함수가 그대로 undefined를 반환한다.
    if (saved !== undefined) vi.mocked(findImageStorageOutcome).mockResolvedValueOnce(saved);
    const result = uploadHomeCarouselImage(admin, await banner());
    if (saved === "success") {
      await expect(result).resolves.toMatchObject({ width: 8, height: 8 });
    } else {
      await expect(result).rejects.toThrow(/^CONSOLE_IMAGE_RESULT_UNCONFIRMED$/);
    }
    expect(upload).toHaveBeenCalledOnce();
    expect(audit).toHaveBeenCalledTimes(writes);
    const request = audit.mock.calls[0]![1];
    const stored = audit.mock.calls[1]![1];
    expect(request).toMatchObject({
      action: auditAction.imageRequested,
      details: { kind: "home" },
    });
    expect(stored).toMatchObject({
      action: auditAction.imageStored,
      outcome: "success",
      details: { requestId: request.id },
    });
    expect(findImageStorageOutcome).toHaveBeenCalledOnce();
    expect(vi.mocked(findImageStorageOutcome).mock.calls[0]![1]).toBe(request.id);
    if (writes === 3) expect(audit.mock.calls[2]![1]).toEqual(stored);
  },
);
