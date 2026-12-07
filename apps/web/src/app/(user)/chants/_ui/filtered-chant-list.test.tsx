import "@testing-library/jest-dom/vitest";

import { type ComponentProps, createElement } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { afterEach, expect, it, vi } from "vitest";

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
    albumCover: "/manito.jpg",
    youtubeId: "video",
    hasOfficial: true,
    isTitle: true,
  },
  {
    title: "SODA",
    slug: "soda",
    albumName: "MANITO",
    albumCover: "/manito.jpg",
    youtubeId: "video",
    hasOfficial: false,
    isTitle: false,
  },
];
afterEach(cleanup);

it("검색 URL로 돌아오면 검색어와 결과를 복원한다", () => {
  render(
    <NuqsTestingAdapter hasMemory searchParams="?q=고민중독">
      <FilteredChantList initialSongs={songs} />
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
      <FilteredChantList initialSongs={songs} />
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

it("검색 단축키는 다른 입력과 조합 중인 키를 가로채지 않는다", () => {
  render(
    <NuqsTestingAdapter>
      <FilteredChantList initialSongs={songs} />
      <input aria-label="다른 입력" />
    </NuqsTestingAdapter>,
  );
  const search = screen.getByRole("textbox", { name: "곡명 또는 앨범명" });
  fireEvent.keyDown(document.body, { key: "/" });
  expect(search).toHaveFocus();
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
      <FilteredChantList initialSongs={songs} />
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
      <FilteredChantList initialSongs={[]} />
    </NuqsTestingAdapter>,
  );
  expect(screen.getByText("아직 공개된 곡이 없어요.")).toBeInTheDocument();
  expect(screen.queryByText("검색 결과가 없어요.")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "전체 곡 보기" })).not.toBeInTheDocument();
});
