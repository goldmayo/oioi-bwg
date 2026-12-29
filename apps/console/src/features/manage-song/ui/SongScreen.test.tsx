import { createHttpTestServer } from "@oioi-bwg/config/vitest/http";
import type { QueryClient } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http as handlers, HttpResponse } from "msw";
import Link from "next/link";
import { beforeEach as beforeHttp } from "vitest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { albumQueryKeys } from "@/entities/album";
import { type AdminSongInformation, songQueryKeys } from "@/entities/song";

import { http } from "@/shared/api/http-client";

import { createQueryClientFixture } from "../../../../tests/query-client";

import { SongScreen } from "./SongScreen";

const server = createHttpTestServer(window.location.href);
const createClient = createQueryClientFixture();
beforeHttp(() => {
  vi.spyOn(http, "patch");
  vi.spyOn(http, "post");
});

const id = "019a0170-0000-7000-8000-000000000001";
const song: AdminSongInformation = {
  id,
  albumId: id,
  album: { name: "앨범" },
  title: "곡",
  slug: "song",
  youtubeId: "video",
  hasOfficialCheer: true,
  hasLyrics: true,
  isTitle: false,
  isVisible: true,
  order: 1,
  updatedAt: "",
  guideWrite: { guideId: id, lockVersion: 1 },
  cheerGuides: [
    {
      id,
      mode: "CONCERT",
      draftEditorAvailable: true,
      currentPublication: { action: "UNPUBLISH", sourceType: "FANDOM" },
    },
  ],
};
let client: QueryClient;
beforeEach(() =>
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  ),
);
afterEach(() => {
  cleanup();
  client?.clear();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});
function setup(mode: "view" | "edit", canManage = true, source = song) {
  const fixture = createClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false }, mutations: { retry: false } },
  });
  client = fixture.client;
  client.setQueryData(songQueryKeys.adminInformation(id), source);
  client.setQueryData(albumQueryKeys.adminList(), {
    items: [{ id, name: "앨범" }],
    nextCursor: null,
  });
  const onMutationError = vi.fn();
  render(
    <fixture.wrapper>
      <Link href="/admin/songs">곡 관리</Link>
      <SongScreen id={id} mode={mode} canManage={canManage} onMutationError={onMutationError} />
    </fixture.wrapper>,
  );
  return { onMutationError };
}

it("기본은 조회이며 legacy 공식 flag로 출처를 추론하지 않고 공연 모드별 작업본 진입을 제공한다", () => {
  setup("view");
  expect(screen.getByRole("heading", { name: song.title })).toBeTruthy();
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.getByText("팬덤")).toBeTruthy();
  expect(screen.queryByText("공식")).toBeNull();
  expect(screen.getAllByRole("img", { name: "비공개" })[0]).toBeTruthy();
  expect(screen.getByText("미등록")).toBeTruthy();
  expect(screen.getByRole("link", { name: /^편집$/ }).getAttribute("href")).toBe(
    `/admin/songs/${id}?edit=true`,
  );
  expect(screen.getByRole("link", { name: "콘서트 편집" }).getAttribute("href")).toBe(
    `/admin/cheer-guides/${id}/edit?returnTo=${encodeURIComponent(`/admin/songs/${id}`)}`,
  );
});

it("재조회·충돌 뒤에도 시작 버전으로 재시도하며 입력을 보존한다", async () => {
  const { onMutationError } = setup("edit");
  server.use(
    handlers.patch("*/api/admin/songs/:id", () =>
      HttpResponse.json({ code: "CHEER_GUIDE_CONFLICT", message: "충돌" }, { status: 409 }),
    ),
  );
  fireEvent.change(screen.getByLabelText("곡 제목"), { target: { value: "수정 중" } });
  await act(() =>
    client.setQueryData(songQueryKeys.adminInformation(id), {
      ...song,
      title: "다른 관리자 수정",
      guideWrite: { guideId: id, lockVersion: 7 },
    }),
  );
  for (let attempt = 1; attempt <= 2; attempt++) {
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    await waitFor(() => expect(onMutationError).toHaveBeenCalledTimes(attempt));
  }
  expect((screen.getByLabelText("곡 제목") as HTMLInputElement).value).toBe("수정 중");
  for (const [, options] of vi.mocked(http.patch).mock.calls)
    expect(options?.json).toMatchObject({
      title: "수정 중",
      guideWrite: song.guideWrite,
      hasOfficialCheer: true,
    });
});

it("취소와 앱 링크의 이탈 확인에서 계속 편집하면 초안과 초점을 보존한다", async () => {
  setup("edit");
  fireEvent.change(screen.getByLabelText("곡 제목"), { target: { value: "미저장" } });
  fireEvent.click(screen.getByRole("button", { name: "취소" }));
  expect(screen.getByRole("alertdialog")).toBeTruthy();
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "계속 편집" })),
  );
  fireEvent.click(screen.getByRole("button", { name: "계속 편집" }));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  fireEvent.click(screen.getByRole("link", { name: "곡 관리" }));
  expect(screen.getByRole("alertdialog")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "계속 편집" }));
  expect((screen.getByLabelText("곡 제목") as HTMLInputElement).value).toBe("미저장");
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
  expect(http.patch).not.toHaveBeenCalled();
});

it("재인증 전에는 곡 정보가 무효화돼도 다시 요청하지 않고 편집 내용을 보존한다", async () => {
  const request = vi.spyOn(http, "get");
  setup("edit", false);
  await act(async () => {
    await client.invalidateQueries({ queryKey: songQueryKeys.adminInformation(id) });
  });
  expect(request).not.toHaveBeenCalled();
  expect(screen.getByLabelText("곡 제목")).toHaveProperty("value", song.title);
  request.mockRestore();
});
async function chooseLrc() {
  const file = new File(["[00:10.00]새 가사"], "concert.lrc");
  Object.defineProperty(file, "text", { value: async () => "[00:10.00]새 가사" });
  fireEvent.change(document.querySelector("input[type=file]")!, { target: { files: [file] } });
  await screen.findByText("concert.lrc");
}

it("공개 중단된 이관 응원법은 LRC를 제거한 뒤 곡 정보만 저장할 수 있다", async () => {
  setup("edit");
  await chooseLrc();
  expect(screen.getByRole("button", { name: "저장" })).toHaveProperty("disabled", true);
  expect(screen.getByText(/콘서트 응원법이 공개 중이 아닙니다/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "선택한 LRC 파일 제거" }));
  expect(screen.getByRole("button", { name: "저장" })).toHaveProperty("disabled", false);
  expect(http.patch).not.toHaveBeenCalled();
});

it("연결된 공연 모드 공개 가사는 확인 후 한 번만 저장하고 조회만 재시도한다", async () => {
  const source: AdminSongInformation = {
    ...song,
    cheerGuides: [
      { id, mode: "FESTIVAL", currentPublication: { action: "PUBLISH", sourceType: "FANDOM" } },
    ],
  };
  setup("edit", true, source);
  let reads = 0;
  server.use(
    handlers.patch("*/api/admin/songs/:id", () =>
      HttpResponse.json({ id, guideWrite: { guideId: id, lockVersion: 2 } }),
    ),
    handlers.get("*/api/admin/songs/:id", () =>
      ++reads === 1
        ? HttpResponse.json({ code: "INTERNAL_ERROR", message: "조회 실패" }, { status: 500 })
        : HttpResponse.json(source),
    ),
  );
  await chooseLrc();
  fireEvent.click(screen.getByRole("button", { name: "저장 전 확인" }));
  const button = await screen.findByRole("button", { name: "가사 교체 및 저장" });
  expect(screen.getByRole("dialog").textContent).toContain("페스티벌 공개 가사");
  expect(http.patch).not.toHaveBeenCalled();
  fireEvent.click(button);
  expect(await screen.findByText(/페스티벌 응원법 공개본에 새 가사/)).toBeTruthy();
  fireEvent.click(await screen.findByRole("button", { name: "곡 정보 다시 불러오기" }));
  expect(await screen.findByRole("link", { name: "곡 정보 보기" })).toBeTruthy();
  expect(reads).toBe(2);
  expect(http.patch).toHaveBeenCalledOnce();
  expect(vi.mocked(http.patch).mock.calls[0][1]?.json).toMatchObject({
    guideWrite: song.guideWrite,
    lrcText: "[00:10.00]새 가사",
  });
});
it("이관 대상이 없으면 곡 가사의 웹 표시 가능성을 안내하고 교체를 취소할 수 있다", async () => {
  setup("edit", true, { ...song, guideWrite: undefined, cheerGuides: [] });
  await chooseLrc();
  expect(screen.getByText(/공개 이력이 없는 곡은 웹에 표시되는 가사/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "저장 전 확인" }));
  const review = await screen.findByRole("dialog");
  expect(review.textContent).toContain("응원·메아리 표시와 세부 타이밍");
  fireEvent.click(screen.getByRole("button", { name: "계속 편집" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByText("concert.lrc")).toBeTruthy();
  expect(http.patch).not.toHaveBeenCalled();
});
