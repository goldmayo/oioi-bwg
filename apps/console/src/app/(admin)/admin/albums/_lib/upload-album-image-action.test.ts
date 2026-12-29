import { AppError } from "@oioi-bwg/server/errors/app-error";
import { headers } from "next/headers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ Origin: "http://127.0.0.1:3001" })),
}));

const getRequestContext = vi.hoisted(() => vi.fn());
const reportServerError = vi.hoisted(() => vi.fn());
const uploadAlbumImage = vi.hoisted(() => vi.fn());

vi.mock("@/server/auth/request-context", () => ({
  getRequestContext,
  getRequestAuthorization: async () => ({
    context: await getRequestContext(),
    decision: "unknown",
    rejectionLogged: false,
  }),
}));
vi.mock("@/server/observability/server-error-reporter", () => ({ reportServerError }));
vi.mock("@oioi-bwg/server/services/album-image-service", () => ({ uploadAlbumImage }));

import { uploadAlbumImageAction } from "./upload-album-image-action";

const context = { ability: {}, user: { id: "019a0170-0000-7000-8000-00000000002a" } };

describe("uploadAlbumImageAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRequestContext.mockResolvedValue(context);
  });

  it("Origin이 없으면 context/storage를 읽기 전에 거절한다", async () => {
    vi.mocked(headers).mockResolvedValueOnce(new Headers());
    await expect(uploadAlbumImageAction(new FormData())).resolves.toEqual({
      success: false,
      code: "FORBIDDEN",
      error: "이미지 업로드에 실패했습니다.",
    });
    expect(getRequestContext).not.toHaveBeenCalled();
    expect(uploadAlbumImage).not.toHaveBeenCalled();
    expect(reportServerError).not.toHaveBeenCalled();
  });

  it("passes the request context and FormData file to the upload service", async () => {
    const file = new File([new Uint8Array([1])], "album.webp", { type: "image/webp" });
    const formData = new FormData();
    formData.set("file", file);
    uploadAlbumImage.mockResolvedValue({
      url: "https://assets.oioibawige.com/images/albums/image-id.webp",
    });

    await expect(uploadAlbumImageAction(formData)).resolves.toEqual({
      success: true,
      url: "https://assets.oioibawige.com/images/albums/image-id.webp",
    });
    expect(getRequestContext).toHaveBeenCalledTimes(1);
    expect(uploadAlbumImage).toHaveBeenCalledWith(context, file);
  });

  it("returns the service validation message without logging it", async () => {
    const validationError = z.string().min(1, "파일이 없습니다.").safeParse("").error;
    uploadAlbumImage.mockRejectedValue(validationError);

    await expect(uploadAlbumImageAction(new FormData())).resolves.toEqual({
      success: false,
      code: "VALIDATION_ERROR",
      error: "파일이 없습니다.",
    });
    expect(uploadAlbumImage).toHaveBeenCalledWith(context, null);
    expect(reportServerError).not.toHaveBeenCalled();
  });

  it.each(["UNAUTHENTICATED", "FORBIDDEN"] as const)(
    "인증·인가 거절은 안전한 코드만 화면에 전달한다 (%s)",
    async (code) => {
      uploadAlbumImage.mockRejectedValue(new AppError(code));

      await expect(uploadAlbumImageAction(new FormData())).resolves.toEqual({
        success: false,
        code,
        error: "이미지 업로드에 실패했습니다.",
      });
      expect(reportServerError).not.toHaveBeenCalled();
    },
  );

  it("reports an unexpected upload failure through the server observability boundary", async () => {
    const rawError = new Error("R2_SECRET_ACCESS_KEY=PRIVATE_MARKER");
    uploadAlbumImage.mockRejectedValue(rawError);

    const result = await uploadAlbumImageAction(new FormData());

    expect(result).toEqual({ success: false, error: "이미지 업로드에 실패했습니다." });
    expect(JSON.stringify(result)).not.toContain(rawError.message);
    expect(reportServerError).toHaveBeenCalledWith(rawError, {
      event: "upload.failure",
      source: "upload-album-image-action",
      operation: "album-image-upload",
      route: "/admin/albums",
      request: { routerKind: "App Router", routeType: "action" },
    });
  });
});
