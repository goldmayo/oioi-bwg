import { useState } from "react";
import type { RowSelectionState } from "@tanstack/react-table";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import type { AdminAlbumSummary } from "@/entities/album";

import { AlbumManagerTable } from "./AlbumManagerTable";

vi.mock("@/shared/model/useMediaQuery", () => ({ useMediaQuery: () => false }));
afterEach(cleanup);

const album: AdminAlbumSummary = {
  id: "019a0170-0000-7000-8000-000000000001",
  name: "Alpha",
  slug: "secret-slug",
  imgUrl: null,
  color: "#123456",
  releaseDate: null,
  isVisible: true,
  createdAt: "",
};
const albums = Array.from({ length: 12 }, (_, index) => ({
  ...album,
  id: `019a0170-0000-7000-8000-${String(index + 1).padStart(12, "0")}`,
  name: `Album ${String(index + 1).padStart(2, "0")}`,
}));
const noop = () => {};

it.each<[string, boolean]>([
  ["ALPHA", true],
  ["SECRET-SLUG", true],
  [" Alpha ", false],
  ["alpha secret", false],
])("이름과 숨겨진 slug를 필드별 OR로 검색하고 공백을 보존한다: %s", (search, found) => {
  render(
    <AlbumManagerTable
      albums={[album]}
      search={search}
      selection={{}}
      onSelectionChange={noop}
      canManage
      hasFilter
      onEdit={noop}
      onDelete={noop}
    />,
  );
  expect(screen.queryByRole("columnheader", { name: "Slug" })).toBeNull();
  expect(Boolean(screen.queryByRole("checkbox", { name: "Alpha 선택" }))).toBe(found);
});

it("페이지 2의 선택을 유지하고 검색 원문 변경 뒤 첫 페이지에서도 선택을 보존한다", async () => {
  function Table({ search }: { search: string }) {
    const [selection, setSelection] = useState<RowSelectionState>({});
    return (
      <AlbumManagerTable
        albums={albums}
        search={search}
        selection={selection}
        onSelectionChange={setSelection}
        canManage
        hasFilter
        onEdit={noop}
        onDelete={noop}
      />
    );
  }
  const view = render(<Table search="album" />);
  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Album 11 선택" }));
  expect(screen.getByText("2 / 2")).toBeTruthy();
  expect(screen.getByRole("checkbox", { name: "Album 11 선택" }).getAttribute("aria-checked")).toBe(
    "true",
  );
  view.rerender(<Table search="ALBUM" />);
  await waitFor(() => expect(screen.getByText("1 / 2")).toBeTruthy());
  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  expect(screen.getByRole("checkbox", { name: "Album 11 선택" }).getAttribute("aria-checked")).toBe(
    "true",
  );
});

it("제어된 정렬과 두 번째 페이지로 직접 진입해도 초기 페이지로 덮어쓰지 않는다", async () => {
  const onPaginationChange = vi.fn();
  render(
    <AlbumManagerTable
      albums={albums}
      search="album"
      sorting={[{ id: "name", desc: true }]}
      pagination={{ pageIndex: 1, pageSize: 10 }}
      onSortingChange={noop}
      onPaginationChange={onPaginationChange}
      selection={{}}
      onSelectionChange={noop}
      canManage
      hasFilter
      onEdit={noop}
      onDelete={noop}
    />,
  );
  await waitFor(() => expect(screen.getByText("2 / 2")).toBeTruthy());
  expect(screen.getByRole("checkbox", { name: "Album 02 선택" })).toBeTruthy();
  expect(screen.queryByRole("checkbox", { name: "Album 12 선택" })).toBeNull();
  expect(onPaginationChange).not.toHaveBeenCalled();
});
