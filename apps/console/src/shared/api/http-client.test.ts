import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.resetModules();
  vi.unstubAllGlobals();
});

describe("http client", () => {
  it("accepts empty 204 DELETE and POST responses", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    const { http } = await import("./http-client");

    await expect(http.delete("https://example.test/admin/albums/1")).resolves.toBeUndefined();
    await expect(
      http.postVoid("https://example.test/admin/notifications/read-all"),
    ).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

it.each([401, 403, 409])(
  "HTTP %i의 인가 재확인 신호를 구분하고 구독을 정리한다",
  async (status) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ code: "FORBIDDEN", message: "거절" }, { status })),
    );
    const { http, onAccessDenied } = await import("./http-client");
    const listener = vi.fn();
    const stop = onAccessDenied(listener);
    await expect(http.postVoid("https://example.test/approve")).rejects.toThrow();
    stop();
    await expect(http.get("https://example.test/songs")).rejects.toThrow();
    expect(listener).toHaveBeenCalledTimes(status === 409 ? 0 : 1);
    if (status !== 409) expect(listener).toHaveBeenCalledWith("/approve");
  },
);
