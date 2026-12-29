import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { afterEach, expect, it, vi } from "vitest";

import { albumQueryKeys } from "@/entities/album";
import { songQueryKeys } from "@/entities/song";

import { SongManagerClient } from "./SongManagerClient";

const http = vi.hoisted(() => ({ patch: vi.fn() }));
vi.mock("@/shared/api/http-client", () => ({ http }));
let client: QueryClient;
afterEach(() => {
  cleanup();
  client?.clear();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("필터 밖 선택도 원본 순서의 JSON으로 내려받고 권한 회수 뒤 다운로드를 막는다", async () => {
  const id = "019a0170-0000-7000-8000-000000000001";
  client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const songs = [
    { id, title: "첫 곡", youtubeId: "pbELDkeLdho" },
    { id: "019a0170-0000-7000-8000-000000000002", title: "미선택 곡", youtubeId: "abcdefghijk" },
    { id: "019a0170-0000-7000-8000-000000000003", title: "마지막 곡", youtubeId: "GyuP2u9WYlc" },
  ];
  client.setQueryData(songQueryKeys.adminList(), {
    items: songs.map((song) => ({
      ...song,
      albumId: id,
      album: { name: "앨범" },
      slug: "song",
      hasOfficialCheer: false,
      isTitle: false,
      isVisible: true,
      order: 1,
      updatedAt: "2026-10-31",
    })),
    nextCursor: null,
  });
  client.setQueryData(albumQueryKeys.adminList(), { items: [], nextCursor: null });
  const createObjectURL = vi.fn<(blob: Blob) => string>(() => "blob:test");
  createObjectURL.mockImplementationOnce(() => {
    throw new Error("다운로드 실패");
  });
  const revokeObjectURL = vi.fn();
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = createObjectURL;
      static revokeObjectURL = revokeObjectURL;
    },
  );
  let filename = "";
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    filename = this.download;
  });
  const view = render(
    <QueryClientProvider client={client}>
      <NuqsTestingAdapter hasMemory>
        <SongManagerClient canManage />
      </NuqsTestingAdapter>
    </QueryClientProvider>,
  );
  expect(screen.queryByRole("button", { name: /파형 작업 파일 다운로드/ })).toBeNull();
  fireEvent.click(screen.getByRole("checkbox", { name: "마지막 곡 선택" }));
  fireEvent.click(screen.getByRole("button", { name: "파형 작업 파일 다운로드 (1곡)" }));
  expect(screen.getByRole("alert").textContent).toBe("다운로드 실패");
  fireEvent.click(screen.getByRole("checkbox", { name: "첫 곡 선택" }));
  expect(screen.queryByRole("alert")).toBeNull();
  fireEvent.change(screen.getByRole("textbox", { name: "곡 검색" }), {
    target: { value: "미선택" },
  });
  expect(screen.queryByRole("checkbox", { name: "첫 곡 선택" })).toBeNull();
  expect(screen.getByText(/필터 밖 2개/)).toBeTruthy();
  expect(screen.getByText("필터 밖 선택도 다운로드에 포함됩니다.")).toBeTruthy();
  const link = new URL(
    screen.getByRole("link", { name: "미선택 곡" }).getAttribute("href")!,
    "http://local",
  );
  const list = new URL(link.searchParams.get("returnTo")!, "http://local");
  expect(list.pathname).toBe("/admin/songs");
  expect(list.searchParams.get("search")).toBe("미선택");
  expect(
    screen.getByRole("checkbox", { name: "미선택 곡 선택" }).getAttribute("aria-checked"),
  ).toBe("false");
  fireEvent.click(screen.getByRole("button", { name: "파형 작업 파일 다운로드 (2곡)" }));
  expect(filename).toMatch(/^oioi-operator-waveform_\d{8}_\d{6}_\d{3}_KST\.json$/);
  expect(createObjectURL).toHaveBeenCalledTimes(2);
  expect(createObjectURL.mock.calls[1]).toHaveLength(1);
  const content = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(createObjectURL.mock.calls[1][0]);
  });
  expect(JSON.parse(content)).toEqual({
    version: 1,
    videoIds: [songs[0].youtubeId, songs[2].youtubeId],
  });
  view.rerender(
    <QueryClientProvider client={client}>
      <NuqsTestingAdapter hasMemory>
        <SongManagerClient canManage={false} />
      </NuqsTestingAdapter>
    </QueryClientProvider>,
  );
  const download = screen.getByRole("button", { name: "파형 작업 파일 다운로드 (2곡)" });
  expect(download.hasAttribute("disabled")).toBe(true);
  fireEvent.click(download);
  expect(createObjectURL).toHaveBeenCalledTimes(2);
  expect(http.patch).not.toHaveBeenCalled();
});
