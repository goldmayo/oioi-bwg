import { createHttpTestServer } from "@oioi-bwg/config/vitest/http";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { http as handlers, HttpResponse } from "msw";
import { beforeEach as beforeHttp } from "vitest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { cheerGuideQueryKeys } from "@/entities/cheer-guide";

import { http } from "@/shared/api/http-client";
import { ApiError } from "@/shared/api/http-errors";

import { createQueryClientFixture } from "../../../../../../../../tests/query-client";

import { useGuideDraftEditor } from "./use-guide-draft-editor";

const server = createHttpTestServer(window.location.href);
const createClient = createQueryClientFixture();
beforeHttp(() => {
  vi.spyOn(http, "get");
  vi.spyOn(http, "patch");
});

const { handleMutationError, access } = vi.hoisted(() => ({
  access: { manage: true, recover: false },
  handleMutationError: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/features/auth", () => ({
  useConsoleAbility: () => ({ can: () => access.manage }),
  useAdminReauthentication: () => ({
    requiresReauthentication: access.recover,
    handleMutationError,
  }),
}));
afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  access.manage = true;
  access.recover = false;
});
const id = "019a0170-0000-7000-8000-000000000001";
const songId = "019a0170-0000-7000-8000-000000000002";
const guide = {
  id,
  mode: "FESTIVAL",
  lockVersion: 1,
  song: { id: songId, title: "곡", albumName: "앨범", currentYoutubeId: "current-id" },
  referenceYoutubeId: "snapshot-id",
  lyrics: [
    {
      startTime: 0,
      isExtra: false,
      segments: [{ text: "원본", isCheer: false, isEcho: false, startTimeOffset: 0 }],
    },
  ],
};
function setup() {
  server.use(handlers.get("*/api/admin/cheer-guides/:id/draft", () => HttpResponse.json(guide)));
  const { client, wrapper } = createClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  client.setQueryData(cheerGuideQueryKeys.editor(id), guide);
  const invalidate = vi.spyOn(client, "invalidateQueries").mockResolvedValue(undefined);
  const hook = renderHook(() => useGuideDraftEditor(id), {
    wrapper,
  });
  return { ...hook, client, invalidate };
}
const input = {
  youtubeId: guide.referenceYoutubeId,
  lyrics: guide.lyrics,
  guideWrite: { guideId: id, lockVersion: 1 },
};
it("Guide endpoint에 저장하고 재조회가 편집 시작 snapshot을 바꾸지 않는다", async () => {
  server.use(
    handlers.patch(
      "*/api/admin/cheer-guides/:id/draft",
      () => HttpResponse.json({ id, lockVersion: 2 }),
      { once: true },
    ),
    handlers.patch("*/api/admin/cheer-guides/:id/draft", () =>
      HttpResponse.json({ id, lockVersion: 3 }),
    ),
  );
  const { result, client, invalidate } = setup();
  let saved: Awaited<ReturnType<typeof result.current.saveSongData>>;
  await act(async () => {
    saved = await result.current.saveSongData(songId, input);
  });
  expect(http.patch).toHaveBeenLastCalledWith(`/api/admin/cheer-guides/${id}/draft`, {
    json: { expectedLockVersion: 1, lyrics: guide.lyrics },
  });
  act(() => {
    client.setQueryData(cheerGuideQueryKeys.editor(id), {
      ...guide,
      lockVersion: 99,
      referenceYoutubeId: "other-video",
    });
  });
  await act(async () => {
    await result.current.saveSongData(songId, { ...input, guideWrite: saved!.guideWrite });
  });
  expect(http.patch).toHaveBeenLastCalledWith(`/api/admin/cheer-guides/${id}/draft`, {
    json: { expectedLockVersion: 2, lyrics: guide.lyrics },
  });
  expect(result.current.song.youtubeId).toBe("snapshot-id");
  expect(invalidate).toHaveBeenCalledWith({ queryKey: cheerGuideQueryKeys.editor(id) });
});
it.each([401, 409])("%s 실패를 호출자에게 전달하고 자동 재전송하지 않는다", async (status) => {
  const error = new ApiError(status, {
    code: status === 401 ? "UNAUTHENTICATED" : "CHEER_GUIDE_CONFLICT",
    message: "저장 실패",
  });
  server.use(
    handlers.patch("*/api/admin/cheer-guides/:id/draft", () =>
      HttpResponse.json({ code: error.code, message: error.message }, { status }),
    ),
  );
  const { result } = setup();
  let received: unknown;
  await act(async () => {
    received = await result.current.saveSongData(songId, input).catch((caught: unknown) => caught);
    expect(received).toMatchObject({ code: error.code, status, message: error.message });
  });
  await waitFor(() => expect(handleMutationError.mock.calls[0]?.[0]).toBe(received));
  expect(http.patch).toHaveBeenCalledTimes(1);
});
it("다른 곡·Guide·기준 영상으로의 저장은 HTTP 요청 전에 거절한다", async () => {
  const { result } = setup();
  await expect(result.current.saveSongData(id, input)).rejects.toMatchObject({ status: 409 });
  await expect(
    result.current.saveSongData(songId, {
      ...input,
      guideWrite: { guideId: songId, lockVersion: 1 },
    }),
  ).rejects.toMatchObject({ status: 409 });
  await expect(
    result.current.saveSongData(songId, { ...input, youtubeId: "other" }),
  ).rejects.toMatchObject({ status: 409 });
  expect(http.patch).not.toHaveBeenCalled();
});

it.each([401, 403])("권한·인증 상태 %s에서는 서버 요청 없이 저장을 거절한다", async (status) => {
  access.manage = false;
  access.recover = status === 401;
  const { result } = setup();
  expect(result.current.canManage).toBe(false);
  await expect(result.current.saveSongData(songId, input)).rejects.toMatchObject({ status });
  expect(http.patch).not.toHaveBeenCalled();
});

function setupRecovery() {
  const { result, ...hook } = setup();
  const readLyrics = vi.fn(() => guide.lyrics);
  const acceptSnapshot = vi.fn();
  result.current.song.draft.handle.current = { readLyrics, acceptSnapshot };
  return { result, readLyrics, acceptSnapshot, ...hook };
}

it("충돌 뒤 실패한 조회와 비교 취소는 입력과 버전을 바꾸지 않고 확인한 최신본으로만 교체한다", async () => {
  const { result, client, acceptSnapshot } = setupRecovery();
  const latest = { ...guide, lockVersion: 3, lyrics: [{ ...guide.lyrics[0], startTime: 2.12 }] };
  server.use(
    handlers.patch("*/api/admin/cheer-guides/:id/draft", () =>
      HttpResponse.json({ code: "CHEER_GUIDE_CONFLICT", message: "충돌" }, { status: 409 }),
    ),
    handlers.get(
      "*/api/admin/cheer-guides/:id/draft",
      () => HttpResponse.json({ code: "INTERNAL_ERROR", message: "오류" }, { status: 500 }),
      { once: true },
    ),
    handlers.get("*/api/admin/cheer-guides/:id/draft", () => HttpResponse.json(latest)),
  );
  await act(async () => {
    await expect(result.current.saveSongData(songId, input)).rejects.toMatchObject({ status: 409 });
    client.setQueryData(cheerGuideQueryKeys.editor(id), { ...guide, lockVersion: 2 });
  });
  expect(result.current.problem?.kind).toBe("conflict");
  expect(result.current.song.draft.saveBlocked).toBe(true);
  await act(() => result.current.checkLatest());
  expect(result.current.check.state).toBe("failed");
  act(() => result.current.acceptLatest());
  expect(acceptSnapshot).not.toHaveBeenCalled();
  expect(result.current.song.guideWrite).toEqual(input.guideWrite);
  await act(() => result.current.checkLatest());
  expect(result.current.check.state).toBe("ready");
  expect(result.current.needsReplacement).toBe(true);
  act(() => result.current.dismissCheck());
  expect(acceptSnapshot).not.toHaveBeenCalled();
  expect(result.current.song.guideWrite).toEqual(input.guideWrite);
  await act(() => result.current.checkLatest());
  act(() => result.current.acceptLatest());
  expect(acceptSnapshot).toHaveBeenCalledExactlyOnceWith(
    latest.lyrics,
    { guideId: id, lockVersion: 3 },
    true,
  );
  expect(result.current.song.draft.saveBlocked).toBe(false);
  expect(result.current.song.guideWrite.lockVersion).toBe(3);
  expect(http.patch).toHaveBeenCalledOnce();
});

it("응답 유실 뒤 요청한 내용이 확인되면 추가 입력을 교체하지 않고 기준 버전만 반영한다", async () => {
  const { result, readLyrics, acceptSnapshot } = setupRecovery();
  readLyrics.mockReturnValue([{ ...guide.lyrics[0], startTime: 1.2 }]);
  server.use(
    handlers.patch("*/api/admin/cheer-guides/:id/draft", () => HttpResponse.error()),
    handlers.get("*/api/admin/cheer-guides/:id/draft", () =>
      HttpResponse.json({ ...guide, lockVersion: 2 }),
    ),
  );
  await act(async () => {
    await expect(result.current.saveSongData(songId, input)).rejects.toThrow();
  });
  expect(result.current.problem?.kind).toBe("unknown");
  await act(() => result.current.checkLatest());
  expect(result.current.needsReplacement).toBe(false);
  act(() => result.current.acceptLatest());
  expect(acceptSnapshot).toHaveBeenCalledExactlyOnceWith(
    guide.lyrics,
    { guideId: id, lockVersion: 2 },
    false,
  );
  expect(http.patch).toHaveBeenCalledOnce();
});

it("다른 공연 모드는 같은 곡이라도 입력을 교체할 수 없다", async () => {
  const { result, acceptSnapshot } = setupRecovery();
  server.use(
    handlers.patch("*/api/admin/cheer-guides/:id/draft", () => HttpResponse.error()),
    handlers.get("*/api/admin/cheer-guides/:id/draft", () =>
      HttpResponse.json({ ...guide, mode: "CONCERT", lockVersion: 2 }),
    ),
  );
  await act(async () => {
    await expect(result.current.saveSongData(songId, input)).rejects.toThrow();
  });
  await act(() => result.current.checkLatest());
  expect(result.current.check.state).toBe("mismatch");
  act(() => result.current.acceptLatest());
  expect(acceptSnapshot).not.toHaveBeenCalled();
  expect(result.current.song.draft.saveBlocked).toBe(true);
});
it("비교 중 최신 버전이 다시 달라지면 확인 전의 입력과 기준 버전을 유지한다", async () => {
  const { result, client, acceptSnapshot } = setupRecovery();
  server.use(
    handlers.patch("*/api/admin/cheer-guides/:id/draft", () => HttpResponse.error()),
    handlers.get("*/api/admin/cheer-guides/:id/draft", () =>
      HttpResponse.json({ ...guide, lockVersion: 2 }),
    ),
  );
  await act(async () => {
    await expect(result.current.saveSongData(songId, input)).rejects.toThrow();
  });
  await act(() => result.current.checkLatest());
  act(() => {
    client.setQueryData(cheerGuideQueryKeys.editor(id), { ...guide, lockVersion: 3 });
  });
  act(() => result.current.acceptLatest());
  expect(result.current.check.state).toBe("changed");
  expect(acceptSnapshot).not.toHaveBeenCalled();
  expect(result.current.song.guideWrite).toEqual(input.guideWrite);
  await expect(result.current.saveSongData(songId, input)).rejects.toMatchObject({ status: 409 });
  expect(http.patch).toHaveBeenCalledOnce();
});

it("저장 결과를 모를 때 서버 버전이 그대로라면 명시적으로 확인한 뒤에만 재시도를 허용한다", async () => {
  const { result, acceptSnapshot } = setupRecovery();
  server.use(handlers.patch("*/api/admin/cheer-guides/:id/draft", () => HttpResponse.error()));
  await act(async () => {
    await expect(result.current.saveSongData(songId, input)).rejects.toThrow();
  });
  await act(() => result.current.checkLatest());
  expect(result.current.check.state).toBe("ready");
  expect(result.current.song.draft.saveBlocked).toBe(true);
  act(() => result.current.acceptLatest());
  expect(acceptSnapshot).not.toHaveBeenCalled();
  expect(result.current.song.draft.saveBlocked).toBe(false);
  expect(result.current.song.guideWrite).toEqual(input.guideWrite);
  expect(http.patch).toHaveBeenCalledOnce();
});
