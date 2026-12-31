import { createHttpTestServer } from "@oioi-bwg/config/vitest/http";
import { act, cleanup, renderHook } from "@testing-library/react";
import { http as handlers, HttpResponse } from "msw";
import { beforeEach as beforeHttp } from "vitest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { cheerGuideQueryKeys } from "@/entities/cheer-guide";
import { songQueryKeys } from "@/entities/song";

import { http } from "@/shared/api/http-client";

import { createQueryClientFixture } from "../../../../../../../tests/query-client";

import { useGuideCreationScreen } from "./use-guide-creation-screen";

const server = createHttpTestServer(window.location.href);
const createClient = createQueryClientFixture();
beforeHttp(() => {
  vi.spyOn(http, "post");
});

const handleMutationError = vi.hoisted(() => vi.fn());
vi.mock("@/features/auth", () => ({
  useConsoleAbility: () => ({ can: () => true }),
  useAdminReauthentication: () => ({ requiresReauthentication: false, handleMutationError }),
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
beforeEach(() => {
  vi.clearAllMocks();
});
const id = "019a0170-0000-7000-8000-000000000001";
const input = {
  songId: id,
  mode: "CONCERT",
  sourceType: "FANDOM",
  sourceUrl: null,
  guideVideoUrl: null,
  description: null,
} as const;
function setup(initialSongId?: string, returnTo?: string) {
  const { client, wrapper } = createClient({ defaultOptions: { queries: { retry: false } } });
  server.use(
    handlers.get("*/api/admin/songs", () => HttpResponse.json({ items: [], nextCursor: null })),
  );
  client.setQueryData(songQueryKeys.adminList(), { items: [], nextCursor: null });
  const invalidate = vi.spyOn(client, "invalidateQueries").mockResolvedValue(undefined);
  const { result } = renderHook(() => useGuideCreationScreen(initialSongId, returnTo), {
    wrapper,
  });
  return { result, invalidate };
}
it.each([
  [undefined, "/admin/cheer-guides?mode=CONCERT&page=2", "/admin/cheer-guides?mode=CONCERT&page=2"],
  [undefined, undefined, "/admin/cheer-guides"],
  [id, undefined, `/admin/songs/${id}?edit=true`],
] as const)(
  "진입한 곡 %s과 목록 %s에 맞게 취소와 추가 후 이동을 구분한다",
  (songId, list, cancel) => {
    const { result } = setup(songId, list);
    const location = { assign: vi.fn(), replace: vi.fn() };
    vi.stubGlobal("location", location);
    result.current.cancel();
    expect(location.assign).toHaveBeenCalledWith(cancel);
    result.current.saved();
    expect(location.replace).toHaveBeenCalledWith(list ?? "/admin/cheer-guides");
  },
);
it("생성 결과 계약을 검증하고 관련 응원법·곡 정보만 무효화한다", async () => {
  server.use(handlers.post("*/api/admin/cheer-guides", () => HttpResponse.json({ id })));
  const { result, invalidate } = setup();
  await act(async () => {
    await result.current.submit(input);
  });
  expect(http.post).toHaveBeenCalledWith("/api/admin/cheer-guides", { json: input });
  expect(invalidate).toHaveBeenCalledWith({ queryKey: cheerGuideQueryKeys.adminList() });
  expect(invalidate).toHaveBeenCalledWith({ queryKey: songQueryKeys.adminInformation(id) });
  expect(handleMutationError).not.toHaveBeenCalled();
});
it("잘못된 성공 응답도 완료로 처리하지 않고 재인증·오류 처리에 전달한다", async () => {
  server.use(handlers.post("*/api/admin/cheer-guides", () => HttpResponse.json({ id: "invalid" })));
  const { result, invalidate } = setup();
  await act(async () => {
    await expect(result.current.submit(input)).rejects.toThrow();
  });
  expect(invalidate).not.toHaveBeenCalled();
  expect(handleMutationError).toHaveBeenCalledTimes(1);
});
