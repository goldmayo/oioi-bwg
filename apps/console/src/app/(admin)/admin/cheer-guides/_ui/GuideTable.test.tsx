import type { ComponentProps } from "react";
import type { OnChangeFn, PaginationState, SortingState } from "@tanstack/react-table";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import type { AdminCheerGuideSummary } from "@/entities/cheer-guide";

import { GuideTable } from "./GuideTable";

afterEach(cleanup);

const guide: AdminCheerGuideSummary = {
  id: "019a0170-0000-7000-8000-000000000001",
  mode: "CONCERT",
  updatedAt: "2026-11-03",
  song: {
    id: "019a0170-0000-7000-8000-000000000002",
    title: "고민중독",
    slug: "tbh",
    albumName: "MANITO",
  },
  currentPublication: null,
  draftEditorAvailable: true,
  editorAvailable: true,
  deletable: false,
};

type TableOptions = Pick<
  ComponentProps<typeof GuideTable>,
  "sorting" | "pagination" | "onSortingChange" | "onPaginationChange" | "returnTo"
>;

function table(guides: AdminCheerGuideSummary[], canManage = true, options: TableOptions = {}) {
  return (
    <GuideTable
      guides={guides}
      canManage={canManage}
      hasFilter={false}
      selection={{}}
      onSelectionChange={() => {}}
      onDelete={() => {}}
      {...options}
    />
  );
}

it("같은 곡도 모드별 응원법 ID로 진입하고 목록 복귀 경로를 보존한다", () => {
  const festivalId = "019a0170-0000-7000-8000-000000000003";
  render(table([guide, { ...guide, id: festivalId, mode: "FESTIVAL" }]));
  const links = screen.getAllByRole("link", { name: "고민중독" });
  expect(links.map((link) => link.getAttribute("href"))).toEqual(
    [guide.id, festivalId].map(
      (id) => `/admin/cheer-guides/${id}/edit?returnTo=%2Fadmin%2Fcheer-guides`,
    ),
  );
});

it("legacy 편집 경로에는 응원법 ID를 전달하고 편집 불가·권한 회수 시 제목 링크를 제거한다", () => {
  const legacy = { ...guide, draftEditorAvailable: false };
  const view = render(table([legacy]));
  expect(screen.getByRole("link", { name: "고민중독" }).getAttribute("href")).toBe(
    `/admin/edit/tbh?guideId=${guide.id}`,
  );
  view.rerender(table([{ ...legacy, editorAvailable: false }]));
  expect(screen.queryByRole("link", { name: "고민중독" })).toBeNull();
  view.rerender(table([{ ...legacy, song: { ...legacy.song, slug: null } }]));
  expect(screen.queryByRole("link", { name: "고민중독" })).toBeNull();
  view.rerender(table([guide], false));
  expect(screen.queryByRole("link", { name: "고민중독" })).toBeNull();
  expect(screen.getByText("고민중독")).toBeTruthy();
});

it("URL에서 복원한 정렬·2페이지를 유지하고 페이지 이동·표시 개수 변경을 부모에 전달한다", async () => {
  const guides = Array.from({ length: 23 }, (_, index) => ({
    ...guide,
    id: `019a0170-0000-7000-8000-${String(index + 1).padStart(12, "0")}`,
    song: {
      ...guide.song,
      id: `019a0170-0000-7000-8000-${String(index + 101).padStart(12, "0")}`,
      title: `응원법 ${String(index + 1).padStart(2, "0")}`,
    },
  }));
  let pagination: PaginationState = { pageIndex: 1, pageSize: 10 };
  const sorting: SortingState = [{ id: "song", desc: true }];
  const onSortingChange = vi.fn<OnChangeFn<SortingState>>();
  const onPaginationChange = vi.fn<OnChangeFn<PaginationState>>((updater) => {
    pagination = typeof updater === "function" ? updater(pagination) : updater;
  });
  const options = () => ({ sorting, pagination, onSortingChange, onPaginationChange });
  const titles = () =>
    within(screen.getByRole("table", { name: "응원법 관리 목록" }))
      .queryAllByRole("link")
      .map((link) => link.textContent);
  const view = render(table(guides, true, options()));
  await waitFor(() => expect(screen.getByText("2 / 3")).toBeTruthy());
  expect(screen.getByRole("columnheader", { name: /^곡/ }).getAttribute("aria-sort")).toBe(
    "descending",
  );
  expect(titles()[0]).toBe("응원법 13");
  expect(titles().at(-1)).toBe("응원법 04");

  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  expect(onPaginationChange).toHaveBeenCalledTimes(1);
  expect(pagination).toEqual({ pageIndex: 2, pageSize: 10 });
  view.rerender(table(guides, true, options()));
  await waitFor(() => expect(titles()).toEqual(["응원법 03", "응원법 02", "응원법 01"]));
  // URL 뒤로·앞으로 이동으로 부모가 새 페이지 상태를 전달한다.
  for (const pageIndex of [1, 0, 1]) {
    pagination = { pageIndex, pageSize: 10 };
    view.rerender(table(guides, true, options()));
    await waitFor(() => expect(screen.getByText(`${pageIndex + 1} / 3`)).toBeTruthy());
    expect(titles()[0]).toBe(pageIndex === 0 ? "응원법 23" : "응원법 13");
  }
  fireEvent.change(screen.getByRole("combobox", { name: "표시 개수" }), {
    target: { value: "20" },
  });
  expect(pagination).toEqual({ pageIndex: 0, pageSize: 20 });
  view.rerender(table(guides, true, options()));
  await waitFor(() => expect(screen.getByText("1 / 2")).toBeTruthy());
  expect(titles()).toHaveLength(20);
  fireEvent.click(screen.getByRole("button", { name: "곡" }));
  expect(onSortingChange).toHaveBeenCalledTimes(1);
});

it.each([true, false])(
  "draftEditorAvailable=%s의 제목·팝오버 편집 링크에 목록 URL을 보존한다",
  async (draftEditorAvailable) => {
    const returnTo =
      "/admin/cheer-guides?search=%EA%B3%A0%EB%AF%BC&mode=FESTIVAL&source=FANDOM&publication=UNPUBLISH&sort=song.desc&page=2&pageSize=10";
    render(table([{ ...guide, draftEditorAvailable }], true, { returnTo }));
    const href = screen.getByRole("link", { name: "고민중독" }).getAttribute("href")!;
    const url = new URL(href, "http://console.local");
    expect(url.pathname).toBe(
      draftEditorAvailable ? `/admin/cheer-guides/${guide.id}/edit` : "/admin/edit/tbh",
    );
    expect(url.searchParams.get("returnTo")).toBe(returnTo);
    expect(href).toContain(`returnTo=${encodeURIComponent(returnTo)}`);
    if (!draftEditorAvailable) expect(url.searchParams.get("guideId")).toBe(guide.id);
    fireEvent.click(screen.getByRole("button", { name: "고민중독 콘서트 응원법 관리" }));
    expect((await screen.findByRole("link", { name: "편집" })).getAttribute("href")).toBe(href);
  },
);
