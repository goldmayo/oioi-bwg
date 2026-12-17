import type { ReactNode } from "react";
import { createHttpTestServer } from "@oioi-bwg/config/vitest/http";
import type { QueryClient } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http as handlers, HttpResponse } from "msw";
import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { beforeEach as beforeHttp } from "vitest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { AdminAlbumSummary } from "@/entities/album";
import { albumQueryKeys } from "@/entities/album";
import { songQueryKeys } from "@/entities/song";

import { http } from "@/shared/api/http-client";

import { createQueryClientFixture } from "../../../../tests/query-client";

import { AlbumManagerClient } from "./AlbumManagerClient";

const server = createHttpTestServer(window.location.href);
const createClient = createQueryClientFixture();
beforeHttp(() => {
  vi.spyOn(http, "delete");
  vi.spyOn(http, "get");
});

vi.mock("@/shared/ui/dialog", () => {
  const Part = ({ children }: { children?: ReactNode }) => <>{children}</>;
  return {
    Dialog: ({ children, open }: { children?: ReactNode; open: boolean }) =>
      open ? <div>{children}</div> : null,
    DialogContent: Part,
    DialogDescription: Part,
    DialogFooter: Part,
    DialogHeader: Part,
    DialogTitle: Part,
  };
});

const album: AdminAlbumSummary = {
  id: "019a0170-0000-7000-8000-000000000001",
  name: "MANITO",
  slug: "manito",
  imgUrl: "https://assets.example.com/manito.webp",
  color: "#E85A9A",
  releaseDate: "2024-04-01T00:00:00.000Z",
  isVisible: true,
  createdAt: "2026-04-02T18:00:57.794Z",
};
const songCache = {
  items: [{ id: "019a0170-0000-7000-8000-000000000002", album: { name: album.name } }],
  nextCursor: null,
};

let queryClient: QueryClient;

function renderManager(searchParams = "", albums = [album]) {
  const fixture = createClient({
    defaultOptions: { mutations: { retry: false }, queries: { retry: false } },
  });
  queryClient = fixture.client;
  queryClient.setQueryData(albumQueryKeys.adminList(), { items: albums, nextCursor: null });
  queryClient.setQueryData(songQueryKeys.adminList(), songCache);
  const onNameChangeOrDelete = vi.fn(() => {
    void queryClient.invalidateQueries({ queryKey: songQueryKeys.adminList() });
  });

  const onUrlUpdate = vi.fn();
  const content = (search: string) => (
    <fixture.wrapper>
      <NuqsTestingAdapter hasMemory searchParams={search} onUrlUpdate={onUrlUpdate}>
        <AlbumManagerClient canManage onNameChangeOrDelete={onNameChangeOrDelete} />
      </NuqsTestingAdapter>
    </fixture.wrapper>
  );
  const view = render(content(searchParams));
  return {
    onNameChangeOrDelete,
    onUrlUpdate,
    navigate: (search: string) => view.rerender(content(search)),
  };
}

beforeEach(() => vi.clearAllMocks());

afterEach(() => {
  cleanup();
  queryClient?.clear();
});

it("검색 결과에서 사라진 앨범의 선택을 유지하고 명시적으로 해제한다", () => {
  renderManager();
  fireEvent.click(screen.getByRole("checkbox", { name: `${album.name} 선택` }));
  fireEvent.change(screen.getByRole("textbox", { name: "앨범 검색" }), {
    target: { value: "없음" },
  });
  expect(screen.getByText("1개 선택됨")).toBeTruthy();
  expect(screen.queryByRole("checkbox", { name: `${album.name} 선택` })).toBeNull();
  fireEvent.change(screen.getByRole("textbox", { name: "앨범 검색" }), { target: { value: "" } });
  expect(
    screen.getByRole("checkbox", { name: `${album.name} 선택` }).getAttribute("aria-checked"),
  ).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "선택 해제" }));
  expect(
    screen.getByRole("checkbox", { name: `${album.name} 선택` }).getAttribute("aria-checked"),
  ).toBe("false");
});

it("URL의 검색·정렬·페이지를 복원하고 검색 reset을 한 번 기록하며 URL 이동에도 선택을 유지한다", async () => {
  const albums = Array.from({ length: 25 }, (_, index) => ({
    ...album,
    id: `019a0170-0000-7000-8000-${String(index + 1).padStart(12, "0")}`,
    name: `MANITO ${String(index + 1).padStart(2, "0")}`,
  }));
  const sort = JSON.stringify([{ id: "name", desc: true }]);
  const query = `?search=mAnItO&sort=${encodeURIComponent(sort)}&page=2`;
  const { onUrlUpdate, navigate } = renderManager(query, albums);
  expect(screen.getByRole("textbox", { name: "앨범 검색" })).toHaveProperty("value", "mAnItO");
  expect(screen.getByText("2 / 3")).toBeTruthy();
  fireEvent.click(screen.getByRole("checkbox", { name: "MANITO 15 선택" }));
  expect(screen.getByText("2 / 3")).toBeTruthy();
  const createUrl = new URL(
    screen.getByRole("link", { name: "앨범 추가" }).getAttribute("href")!,
    "http://local",
  );
  const returnTo = new URL(createUrl.searchParams.get("returnTo")!, "http://local");
  expect(returnTo.pathname).toBe("/admin/albums");
  expect(returnTo.searchParams.get("sort")).toBe(sort);
  expect(returnTo.searchParams.get("page")).toBe("2");
  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  await waitFor(() => expect(onUrlUpdate).toHaveBeenCalledTimes(1));
  expect(onUrlUpdate.mock.calls[0][0].searchParams.get("page")).toBe("3");
  expect(onUrlUpdate.mock.calls[0][0].options.history).toBe("push");
  onUrlUpdate.mockClear();
  fireEvent.change(screen.getByRole("textbox", { name: "앨범 검색" }), {
    target: { value: "MANITO" },
  });
  await waitFor(() => expect(onUrlUpdate).toHaveBeenCalledTimes(1));
  expect(onUrlUpdate.mock.calls[0][0].searchParams.get("search")).toBe("MANITO");
  expect(onUrlUpdate.mock.calls[0][0].searchParams.has("page")).toBe(false);
  expect(onUrlUpdate.mock.calls[0][0].options).toMatchObject({
    history: "replace",
    shallow: true,
    scroll: false,
  });
  expect(screen.getByText("1 / 3")).toBeTruthy();
  await act(async () => navigate("?search=MANITO"));
  await act(async () => navigate(query));
  expect(screen.getByText("2 / 3")).toBeTruthy();
  expect(
    screen.getByRole("checkbox", { name: "MANITO 15 선택" }).getAttribute("aria-checked"),
  ).toBe("true");
  onUrlUpdate.mockClear();
  await act(async () => navigate("?search=15&page=99"));
  await waitFor(() => expect(onUrlUpdate).toHaveBeenCalledTimes(1));
  expect(onUrlUpdate.mock.calls[0][0].searchParams.has("page")).toBe(false);
  expect(onUrlUpdate.mock.calls[0][0].options.history).toBe("replace");
  expect(screen.getByText("1 / 1")).toBeTruthy();
});

it("잘못된 정렬·페이지·크기는 기본값으로 읽고 원 URL을 다시 쓰지 않는다", () => {
  const { onUrlUpdate } = renderManager('?sort=[{"id":"actions","desc":true}]&page=-1&size=15');
  expect(screen.getByText("1 / 1")).toBeTruthy();
  expect(screen.getByRole("combobox", { name: "표시 개수" })).toHaveProperty("value", "10");
  const createUrl = new URL(
    screen.getByRole("link", { name: "앨범 추가" }).getAttribute("href")!,
    "http://local",
  );
  expect(createUrl.searchParams.get("returnTo")).toBe("/admin/albums");
  expect(onUrlUpdate).not.toHaveBeenCalled();
});

it("refetches the active Album list and stales the Song list after delete", async () => {
  server.use(
    handlers.delete("*/api/admin/albums/:id", () => new HttpResponse(null, { status: 204 })),
  );
  server.use(
    handlers.get("*/api/admin/albums", () => HttpResponse.json({ items: [], nextCursor: null })),
  );
  const { onNameChangeOrDelete } = renderManager();

  fireEvent.click(screen.getByRole("button", { name: `${album.name} 관리` }));
  fireEvent.click(screen.getByRole("button", { name: "삭제" }));
  const deleteButtons = screen.getAllByRole("button", { name: "삭제" });
  fireEvent.click(deleteButtons[deleteButtons.length - 1]);

  await waitFor(() =>
    expect(http.delete).toHaveBeenCalledWith(
      "/api/admin/albums/019a0170-0000-7000-8000-000000000001",
    ),
  );
  await waitFor(() => expect(http.get).toHaveBeenCalledOnce());
  expect(onNameChangeOrDelete).toHaveBeenCalledOnce();
  expect(queryClient.getQueryData(albumQueryKeys.adminList())).toEqual({
    items: [],
    nextCursor: null,
  });
  expect(queryClient.getQueryState(songQueryKeys.adminList())?.isInvalidated).toBe(true);
});
