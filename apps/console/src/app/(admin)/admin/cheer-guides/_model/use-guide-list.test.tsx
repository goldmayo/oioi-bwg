import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { afterEach, expect, it, vi } from "vitest";

import { cheerGuideQueryKeys } from "@/entities/cheer-guide";

import { useGuideList } from "./use-guide-list";

afterEach(cleanup);
it("같은 곡의 모드별 선택을 구분하고 필터·재조회에도 선택을 보존한다", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const ids = ["019a0170-0000-7000-8000-000000000001", "019a0170-0000-7000-8000-000000000002"];
  const song = {
    id: "019a0170-0000-7000-8000-000000000003",
    title: "곡",
    slug: "song",
    albumName: "앨범",
  };
  const items = (["CONCERT", "FESTIVAL"] as const).map((mode, index) => ({
    id: ids[index],
    mode,
    song,
    updatedAt: "",
    currentPublication: null,
    editorAvailable: false,
    deletable: false,
  }));
  client.setQueryData(cheerGuideQueryKeys.adminList(), { items, nextCursor: null });
  const { result, unmount } = renderHook(useGuideList, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <NuqsTestingAdapter hasMemory>{children}</NuqsTestingAdapter>
      </QueryClientProvider>
    ),
  });
  act(() => result.current.setSelection({ [ids[0]]: true, [ids[1]]: true }));
  await act(async () => {
    await result.current.changeFilter("mode", "FESTIVAL");
  });
  expect(result.current.guides).toBe(items);
  expect(result.current.filters.mode).toBe("FESTIVAL");
  expect(result.current.selected.map((guide) => guide.id)).toEqual(ids);
  await act(() =>
    client.setQueryData(cheerGuideQueryKeys.adminList(), { items: [items[1]], nextCursor: null }),
  );
  await waitFor(() => expect(result.current.selected.map((guide) => guide.id)).toEqual([ids[1]]));
  act(() => result.current.setSelection({}));
  expect(result.current.selected).toEqual([]);
  unmount();
  client.clear();
});

function mount(searchParams = "") {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const items = Array.from({ length: 60 }, (_, index) => ({
    id: `guide-${index}`,
    mode: index % 2 ? ("FESTIVAL" as const) : ("CONCERT" as const),
    song: { id: `song-${index}`, title: `곡 ${index}`, slug: `song-${index}`, albumName: "앨범" },
    updatedAt: "",
    currentPublication: null,
    editorAvailable: false,
    deletable: false,
  }));
  const onUrlUpdate = vi.fn();
  client.setQueryData(cheerGuideQueryKeys.adminList(), { items, nextCursor: null });
  const hook = renderHook(useGuideList, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <NuqsTestingAdapter hasMemory searchParams={searchParams} onUrlUpdate={onUrlUpdate}>
          {children}
        </NuqsTestingAdapter>
      </QueryClientProvider>
    ),
  });
  return {
    ...hook,
    client,
    items,
    onUrlUpdate,
    navigate: (query: string) => {
      searchParams = query;
      hook.rerender();
    },
  };
}

it("공유 URL의 조건·다중 정렬·페이지를 복원하고 편집 복귀 URL에는 목록 상태만 담는다", () => {
  const sort = [
    { id: "song", desc: true },
    { id: "mode", desc: false },
  ];
  const { result, onUrlUpdate, unmount, client } = mount(
    `?search=앨범&mode=FESTIVAL&source=NONE&publication=NONE&sort=${encodeURIComponent(JSON.stringify(sort))}&page=2&size=20&overlay=filters`,
  );
  expect(result.current.filters).toEqual({
    search: "앨범",
    mode: "FESTIVAL",
    source: "NONE",
    publication: "NONE",
  });
  expect(result.current.guides).toHaveLength(60);
  expect(result.current.sorting).toEqual(sort);
  expect(result.current.pagination).toEqual({ pageIndex: 1, pageSize: 20 });
  const url = new URL(result.current.returnTo, "http://local");
  expect(url.pathname).toBe("/admin/cheer-guides");
  expect(url.searchParams.get("sort")).toBe(JSON.stringify(sort));
  expect(url.searchParams.get("page")).toBe("2");
  expect(url.searchParams.has("overlay")).toBe(false);
  expect(onUrlUpdate).not.toHaveBeenCalled();
  unmount();
  client.clear();
});

it.each([
  "?mode=wrong&source=wrong&publication=wrong&page=0&size=15&sort=wrong",
  '?sort=[{"id":"unknown","desc":true}]&page=-2',
  '?sort=[{"id":"song","desc":"true"}]&page=1.5',
  '?sort=[{"id":"song","desc":true},{"id":"song","desc":false}]&page=Infinity',
])("잘못된 URL은 기본 조건과 페이지로 읽고 URL을 덮어쓰지 않는다: %s", (query) => {
  const { result, onUrlUpdate, unmount, client } = mount(query);
  expect(result.current.filters).toEqual({
    search: "",
    mode: "all",
    source: "all",
    publication: "all",
  });
  expect(result.current.sorting).toEqual([]);
  expect(result.current.pagination).toEqual({ pageIndex: 0, pageSize: 10 });
  expect(result.current.returnTo).toBe("/admin/cheer-guides");
  expect(onUrlUpdate).not.toHaveBeenCalled();
  unmount();
  client.clear();
});

it("조건 적용·정렬·페이지 크기를 한 번에 기록하고 native updater와 검색 replace를 지원한다", async () => {
  const { result, onUrlUpdate, unmount, client } = mount("?page=3");
  await act(async () => {
    await result.current.applyFilters({ mode: "FESTIVAL", source: "NONE", publication: "NONE" });
  });
  expect(onUrlUpdate).toHaveBeenCalledTimes(1);
  expect(onUrlUpdate.mock.calls[0][0].searchParams.toString()).toBe(
    "mode=FESTIVAL&source=NONE&publication=NONE",
  );
  expect(onUrlUpdate.mock.calls[0][0].options).toMatchObject({
    history: "push",
    shallow: true,
    scroll: false,
  });
  act(() =>
    result.current.onPaginationChange((previous) => ({
      ...previous,
      pageIndex: previous.pageIndex + 1,
    })),
  );
  await waitFor(() => expect(onUrlUpdate).toHaveBeenCalledTimes(2));
  expect(result.current.pagination.pageIndex).toBe(1);
  expect(onUrlUpdate.mock.calls[1][0].searchParams.get("page")).toBe("2");
  act(() =>
    result.current.onSortingChange((previous) => [...previous, { id: "song", desc: true }]),
  );
  await waitFor(() => expect(onUrlUpdate).toHaveBeenCalledTimes(3));
  expect(result.current.sorting).toEqual([{ id: "song", desc: true }]);
  expect(onUrlUpdate.mock.calls[2][0].searchParams.has("page")).toBe(false);
  act(() => result.current.onPaginationChange({ pageIndex: 1, pageSize: 20 }));
  await waitFor(() => expect(onUrlUpdate).toHaveBeenCalledTimes(4));
  expect(result.current.pagination).toEqual({ pageIndex: 0, pageSize: 20 });
  await act(async () => {
    await result.current.changeFilter("search", "앨범");
  });
  expect(onUrlUpdate).toHaveBeenCalledTimes(5);
  expect(onUrlUpdate.mock.calls[4][0].options.history).toBe("replace");
  unmount();
  client.clear();
});

it("URL 이동에도 선택을 유지하고 테이블의 페이지 범위 수리를 replace로 기록한다", async () => {
  const { result, navigate, items, client, onUrlUpdate, unmount } = mount("?page=3");
  act(() => result.current.setSelection({ [items[0].id]: true, [items[1].id]: true }));
  const selection = result.current.selection;
  await act(async () => navigate("?mode=FESTIVAL&page=2"));
  expect(result.current.filters.mode).toBe("FESTIVAL");
  expect(result.current.pagination.pageIndex).toBe(1);
  await act(async () => navigate("?page=3"));
  expect(result.current.filters.mode).toBe("all");
  expect(result.current.pagination.pageIndex).toBe(2);
  expect(result.current.selection).toBe(selection);
  expect(result.current.selected.map(({ id }) => id)).toEqual([items[0].id, items[1].id]);
  await act(() =>
    client.setQueryData(cheerGuideQueryKeys.adminList(), {
      items: items.slice(0, 11),
      nextCursor: null,
    }),
  );
  await waitFor(() => expect(result.current.guides).toHaveLength(11));
  expect(result.current.pagination.pageIndex).toBe(2);
  act(() => result.current.onPageOverflow(1));
  await waitFor(() => expect(result.current.pagination.pageIndex).toBe(1));
  expect(onUrlUpdate).toHaveBeenCalledTimes(1);
  expect(onUrlUpdate.mock.calls[0][0].options.history).toBe("replace");
  unmount();
  client.clear();
});
