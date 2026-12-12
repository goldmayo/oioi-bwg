import { useState } from "react";
import type { RowSelectionState } from "@tanstack/react-table";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import type { AdminSongSummary } from "@/entities/song";

import { SongManagerTable } from "./SongManagerTable";

vi.mock("@/shared/model/useMediaQuery", () => ({ useMediaQuery: () => false }));
afterEach(cleanup);
const song: AdminSongSummary = {
  id: "019a0170-0000-7000-8000-000000000001",
  albumId: "019a0170-0000-7000-8000-000000000002",
  album: { name: "앨범" },
  title: "곡 A",
  slug: "song-a",
  youtubeId: "pbELDkeLdho",
  hasOfficialCheer: false,
  isTitle: false,
  isVisible: true,
  order: 1,
  updatedAt: "2026-10-31",
};
it("실제 테이블 체크박스는 제어된 선택을 갱신하고 권한 회수 시 비활성화한다", () => {
  const change = vi.fn();
  function Table({ canManage }: { canManage: boolean }) {
    const [selection, setSelection] = useState<RowSelectionState>({});
    return (
      <SongManagerTable
        songs={[song]}
        selection={selection}
        onSelectionChange={(updater) => {
          const next = typeof updater === "function" ? updater(selection) : updater;
          change(next);
          setSelection(next);
        }}
        canManage={canManage}
        hasFilter={false}
        onEdit={() => {}}
        onDelete={() => {}}
      />
    );
  }
  const view = render(<Table canManage />);
  const checkbox = screen.getByRole("checkbox", { name: "곡 A 선택" });
  expect(checkbox.getAttribute("aria-checked")).toBe("false");
  fireEvent.click(checkbox);
  expect(change).toHaveBeenLastCalledWith({ [song.id]: true });
  expect(screen.getByRole("checkbox", { name: "곡 A 선택" }).getAttribute("aria-checked")).toBe(
    "true",
  );
  view.rerender(<Table canManage={false} />);
  expect(screen.getByRole("checkbox", { name: "곡 A 선택" }).hasAttribute("disabled")).toBe(true);
  fireEvent.click(screen.getByRole("checkbox", { name: "곡 A 선택" }));
  expect(change).toHaveBeenCalledTimes(1);
});

const searchableSongs: AdminSongSummary[] = [
  { ...song, title: "첫 곡", slug: null },
  {
    ...song,
    id: "019a0170-0000-7000-8000-000000000003",
    title: "Alpha",
    slug: "Secret-SLUG",
    album: { name: "Hidden Album" },
  },
  {
    ...song,
    id: "019a0170-0000-7000-8000-000000000004",
    title: "Alpha 외부",
    slug: "other",
    albumId: "019a0170-0000-7000-8000-000000000005",
  },
];

it.each<[string, string, string[]]>([
  ["SECRET-slug", "all", ["Alpha 선택"]],
  ["HIDDEN ALBUM", song.albumId, ["Alpha 선택"]],
  ["ALPHA", searchableSongs[2].albumId, ["Alpha 외부 선택"]],
  [" Alpha ", "all", []],
  ["alpha secret", "all", []],
  ["Alpha", song.albumId.slice(0, -1), []],
])(
  "숨겨진 열도 필드별 OR 검색하고 앨범은 정확히 AND로 조합한다: %s / %s",
  (search, albumFilter, labels) => {
    render(
      <SongManagerTable
        songs={searchableSongs}
        search={search}
        albumFilter={albumFilter}
        selection={{}}
        onSelectionChange={vi.fn()}
        canManage
        hasFilter
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    expect(screen.queryByRole("columnheader", { name: "Slug" })).toBeNull();
    expect(screen.queryByRole("columnheader", { name: "앨범" })).toBeNull();
    expect(
      screen.queryAllByRole("checkbox").map((checkbox) => checkbox.getAttribute("aria-label")),
    ).toEqual(labels);
  },
);

it("두 번째 페이지 선택은 페이지를 유지하고 검색 원문이 바뀌면 첫 페이지로 돌아간다", async () => {
  const songs = Array.from({ length: 12 }, (_, index) => ({
    ...song,
    id: `${song.id}-${index}`,
    title: `Song ${index + 1}`,
  }));
  function Table({ search }: { search: string }) {
    const [selection, setSelection] = useState<RowSelectionState>({});
    return (
      <SongManagerTable
        songs={songs}
        search={search}
        selection={selection}
        onSelectionChange={setSelection}
        canManage
        hasFilter
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />
    );
  }
  const view = render(<Table search="song" />);
  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  expect(screen.getByText("2 / 2")).toBeTruthy();
  fireEvent.click(screen.getByRole("checkbox", { name: "Song 11 선택" }));
  expect(screen.getByText("2 / 2")).toBeTruthy();
  expect(screen.getByRole("checkbox", { name: "Song 11 선택" }).getAttribute("aria-checked")).toBe(
    "true",
  );
  view.rerender(<Table search="SONG" />);
  await waitFor(() => expect(screen.getByText("1 / 2")).toBeTruthy());
  expect(screen.getByRole("checkbox", { name: "Song 1 선택" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  expect(screen.getByRole("checkbox", { name: "Song 11 선택" }).getAttribute("aria-checked")).toBe(
    "true",
  );
});
