import "@testing-library/jest-dom/vitest";

import { type ComponentProps, createElement } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AlbumPicker } from "./album-picker";
import { FilteredChantList } from "./filtered-chant-list";

vi.mock("next/link", () => ({
  default: ({ prefetch: _prefetch, ...props }: ComponentProps<"a"> & { prefetch?: boolean }) => (
    <a {...props} />
  ),
}));
vi.mock("next/image", () => ({
  default: ({ fill: _fill, ...props }: ComponentProps<"img"> & { fill?: boolean }) =>
    createElement("img", props),
}));
const songs = [
  {
    title: "고민중독",
    slug: "t-b-h",
    albumName: "MANITO",
    albumSlug: "manito",
    albumCover: "/manito.jpg",
    youtubeId: "video",
    hasOfficial: true,
    isTitle: true,
  },
  {
    title: "SODA",
    slug: "soda",
    albumName: "MANITO",
    albumSlug: "manito",
    albumCover: "/manito.jpg",
    youtubeId: "video",
    hasOfficial: false,
    isTitle: false,
  },
];
const albums = [
  { slug: "manito", name: "MANITO", cover: "/manito.jpg", releaseDate: "2024-04-01", songCount: 2 },
];
beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("검색 URL로 돌아오면 검색어와 결과를 복원한다", () => {
  render(
    <NuqsTestingAdapter hasMemory searchParams="?q=고민중독">
      <FilteredChantList initialSongs={songs} albums={albums} />
    </NuqsTestingAdapter>,
  );
  expect(screen.getByRole("textbox", { name: "곡명 또는 앨범명" })).toHaveValue("고민중독");
  expect(screen.getByRole("status")).toHaveTextContent("1곡");
  expect(screen.getByRole("link")).toHaveAttribute("href", "/songs/t-b-h");
});

it("빈 검색에서 전체 곡으로 복귀하고 다른 URL 조건과 입력 초점을 보존한다", async () => {
  const onUrlUpdate = vi.fn();
  render(
    <NuqsTestingAdapter hasMemory searchParams="?keep=1" onUrlUpdate={onUrlUpdate}>
      <FilteredChantList initialSongs={songs} albums={albums} />
    </NuqsTestingAdapter>,
  );
  const input = screen.getByRole("textbox", { name: "곡명 또는 앨범명" });
  fireEvent.change(input, { target: { value: "없는 곡" } });
  expect(await screen.findByText("검색 결과가 없어요.")).toBeInTheDocument();
  await waitFor(() =>
    expect(onUrlUpdate.mock.calls.at(-1)?.[0].searchParams.get("q")).toBe("없는 곡"),
  );
  fireEvent.click(screen.getByRole("button", { name: "전체 곡 보기" }));
  await waitFor(() => expect(onUrlUpdate.mock.calls.at(-1)?.[0].searchParams.get("q")).toBeNull());
  expect(onUrlUpdate.mock.calls.at(-1)?.[0].searchParams.get("keep")).toBe("1");
  expect(input).toHaveValue("");
  expect(input).toHaveFocus();
  expect(screen.getByRole("status")).toHaveTextContent("2곡");
});

it("문자 단독 키로 검색 초점을 가로채지 않는다", () => {
  render(
    <NuqsTestingAdapter>
      <FilteredChantList initialSongs={songs} albums={albums} />
      <input aria-label="다른 입력" />
    </NuqsTestingAdapter>,
  );
  const search = screen.getByRole("textbox", { name: "곡명 또는 앨범명" });
  fireEvent.keyDown(document.body, { key: "/" });
  expect(search).not.toHaveFocus();
  const other = screen.getByRole("textbox", { name: "다른 입력" });
  other.focus();
  expect(fireEvent.keyDown(other, { key: "/" })).toBe(true);
  expect(other).toHaveFocus();
  fireEvent.keyDown(document.body, { key: "/", isComposing: true });
  expect(other).toHaveFocus();
});

it("Escape는 조합 중에는 유지하고 완료 후 검색만 지운다", async () => {
  render(
    <NuqsTestingAdapter hasMemory searchParams="?q=SODA&keep=1">
      <FilteredChantList initialSongs={songs} albums={albums} />
    </NuqsTestingAdapter>,
  );
  const input = screen.getByRole("textbox", { name: "곡명 또는 앨범명" });
  input.focus();
  fireEvent.keyDown(input, { key: "Escape", isComposing: true });
  expect(input).toHaveValue("SODA");
  fireEvent.keyDown(input, { key: "Escape" });
  await waitFor(() => expect(input).toHaveValue(""));
  expect(input).toHaveFocus();
  expect(screen.getByRole("status")).toHaveTextContent("2곡");
});

it("공개 곡이 없는 상태를 검색 실패와 구분한다", () => {
  render(
    <NuqsTestingAdapter>
      <FilteredChantList initialSongs={[]} albums={[]} />
    </NuqsTestingAdapter>,
  );
  expect(screen.getByText("아직 공개된 곡이 없어요.")).toBeInTheDocument();
  expect(screen.queryByText("검색 결과가 없어요.")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "전체 곡 보기" })).not.toBeInTheDocument();
});

it("모바일 초안은 적용 전 URL과 목록을 바꾸지 않고 닫으면 취소한다", async () => {
  const onUrlUpdate = vi.fn();
  render(
    <NuqsTestingAdapter hasMemory searchParams="?keep=1" onUrlUpdate={onUrlUpdate}>
      <FilteredChantList initialSongs={songs} albums={albums} />
    </NuqsTestingAdapter>,
  );
  fireEvent.click(screen.getByRole("button", { name: "필터" }));
  fireEvent.click(screen.getByRole("button", { name: "앨범 전체" }));
  fireEvent.click(screen.getByRole("button", { name: "MANITO" }));
  fireEvent.click(screen.getByRole("switch", { name: "타이틀곡만" }));
  expect(screen.getByRole("button", { name: "1곡 보기" })).toBeInTheDocument();
  expect(onUrlUpdate).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "필터 닫기" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(screen.getByRole("status")).toHaveTextContent("2곡");
  fireEvent.click(screen.getByRole("button", { name: "필터" }));
  expect(screen.getByRole("button", { name: "앨범 전체" })).toBeInTheDocument();
  expect(screen.getByRole("switch")).not.toBeChecked();
});

it("앨범 검색·선택 후 요약에서 적용하고 검색어와 다른 URL 값을 유지한다", async () => {
  const onUrlUpdate = vi.fn();
  render(
    <NuqsTestingAdapter hasMemory searchParams="?q=MANITO&keep=1" onUrlUpdate={onUrlUpdate}>
      <FilteredChantList initialSongs={songs} albums={albums} />
    </NuqsTestingAdapter>,
  );
  fireEvent.click(screen.getByRole("button", { name: "필터" }));
  fireEvent.click(screen.getByRole("button", { name: "앨범 전체" }));
  fireEvent.change(screen.getByRole("textbox", { name: "앨범명으로 검색" }), {
    target: { value: "없는 앨범" },
  });
  expect(screen.getByText("검색한 앨범이 없어요.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "MANITO" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "앨범 검색어 지우기" }));
  fireEvent.click(screen.getByRole("button", { name: "MANITO" }));
  expect(screen.queryByRole("textbox", { name: "앨범명으로 검색" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("switch", { name: "타이틀곡만" }));
  fireEvent.click(screen.getByRole("button", { name: "1곡 보기" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  await waitFor(() =>
    expect(onUrlUpdate.mock.calls.at(-1)?.[0].searchParams.get("album")).toBe("manito"),
  );
  const update = onUrlUpdate.mock.calls.at(-1)?.[0];
  expect(update.searchParams.get("title")).toBe("true");
  expect(update.searchParams.get("q")).toBe("MANITO");
  expect(update.searchParams.get("keep")).toBe("1");
  expect(screen.getByRole("status")).toHaveTextContent("1곡");
  expect(screen.queryByRole("link", { name: /SODA/ })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /^필터/ })).toHaveFocus();
});

it("앨범과 타이틀 조건을 URL에서 복원하고 0건 복구 시 조건을 모두 해제한다", async () => {
  const onUrlUpdate = vi.fn();
  render(
    <NuqsTestingAdapter
      hasMemory
      searchParams="?q=SODA&album=manito&title=true&keep=1"
      onUrlUpdate={onUrlUpdate}
    >
      <FilteredChantList initialSongs={songs} albums={albums} />
    </NuqsTestingAdapter>,
  );
  expect(screen.getByText("검색 결과가 없어요.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "전체 곡 보기" }));
  await waitFor(() =>
    expect(onUrlUpdate.mock.calls.at(-1)?.[0].searchParams.toString()).toBe("keep=1"),
  );
  expect(screen.getByRole("status")).toHaveTextContent("2곡");
});

it("선택한 앨범과 타이틀 조건을 교차 적용해 다른 앨범의 타이틀곡을 제외한다", () => {
  const other = {
    ...songs[0]!,
    title: "CEREMONY",
    slug: "ceremony",
    albumSlug: "ceremony",
    albumName: "CEREMONY",
  };
  render(
    <NuqsTestingAdapter searchParams="?album=manito&title=true">
      <FilteredChantList initialSongs={[...songs, other]} albums={albums} />
    </NuqsTestingAdapter>,
  );
  expect(screen.getByRole("status")).toHaveTextContent("1곡");
  expect(screen.getByRole("link")).toHaveAttribute("href", "/songs/t-b-h");
});

it("앨범이 40개여도 검색으로 찾은 앨범의 식별자를 선택한다", () => {
  const onSelect = vi.fn();
  const manyAlbums = Array.from({ length: 40 }, (_, index) => ({
    ...albums[0]!,
    slug: `album-${index}`,
    name: `앨범 ${index}`,
  }));
  render(<AlbumPicker albums={manyAlbums} value="" onSelect={onSelect} />);
  fireEvent.change(screen.getByRole("textbox", { name: "앨범명으로 검색" }), {
    target: { value: "앨범 39" },
  });
  expect(screen.getByRole("status")).toHaveTextContent("1개 앨범");
  fireEvent.click(screen.getByRole("button", { name: "앨범 39" }));
  expect(onSelect).toHaveBeenCalledWith("album-39");
});

it("앨범 검색어를 지워도 선택을 바꾸지 않고 검색창으로 초점을 돌린다", () => {
  const onSelect = vi.fn();
  render(<AlbumPicker albums={albums} value="manito" onSelect={onSelect} />);
  const input = screen.getByRole("textbox", { name: "앨범명으로 검색" });
  fireEvent.change(input, { target: { value: "없는 앨범" } });
  const clear = screen.getByRole("button", { name: "앨범 검색어 지우기" });
  clear.focus();
  fireEvent.click(clear);
  expect(input).toHaveValue("");
  expect(input).toHaveFocus();
  expect(screen.getByRole("button", { name: "MANITO" })).toHaveAttribute("aria-pressed", "true");
  expect(onSelect).not.toHaveBeenCalled();
});

it("앨범 선택에서 Escape로 돌아와도 모바일 필터 초안과 적용 전 URL을 보존한다", async () => {
  const onUrlUpdate = vi.fn();
  render(
    <NuqsTestingAdapter hasMemory onUrlUpdate={onUrlUpdate}>
      <FilteredChantList initialSongs={songs} albums={albums} />
    </NuqsTestingAdapter>,
  );
  fireEvent.click(screen.getByRole("button", { name: "필터" }));
  fireEvent.click(screen.getByRole("switch", { name: "타이틀곡만" }));
  fireEvent.click(screen.getByRole("button", { name: "앨범 전체" }));
  fireEvent.keyDown(screen.getByRole("textbox", { name: "앨범명으로 검색" }), { key: "Escape" });
  expect(screen.getByRole("switch", { name: "타이틀곡만" })).toBeChecked();
  expect(screen.getByRole("button", { name: "1곡 보기" })).toBeInTheDocument();
  expect(onUrlUpdate).not.toHaveBeenCalled();
  await waitFor(() => expect(screen.getByRole("button", { name: "앨범 전체" })).toHaveFocus());
});

it("데스크톱은 앨범 선택 즉시 적용하고 팝오버를 닫으며 열었던 버튼으로 돌아간다", async () => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(min-width: 768px)",
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const onUrlUpdate = vi.fn();
  render(
    <NuqsTestingAdapter hasMemory searchParams="?keep=1" onUrlUpdate={onUrlUpdate}>
      <FilteredChantList initialSongs={songs} albums={albums} />
    </NuqsTestingAdapter>,
  );
  expect(screen.queryByRole("button", { name: "필터" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "전체 앨범" }));
  fireEvent.click(screen.getByRole("button", { name: "MANITO" }));
  await waitFor(() =>
    expect(onUrlUpdate.mock.calls.at(-1)?.[0].searchParams.get("album")).toBe("manito"),
  );
  expect(onUrlUpdate.mock.calls.at(-1)?.[0].searchParams.get("keep")).toBe("1");
  expect(screen.queryByRole("textbox", { name: "앨범명으로 검색" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "MANITO" })).toHaveFocus();
});
