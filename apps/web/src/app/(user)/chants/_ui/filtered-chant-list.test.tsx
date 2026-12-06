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

it("검색과 지우기를 URL에 반영하고 다른 검색 조건은 보존한다", async () => {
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
  fireEvent.click(screen.getByRole("button", { name: "검색어 지우기" }));
  await waitFor(() => expect(onUrlUpdate.mock.calls.at(-1)?.[0].searchParams.get("q")).toBeNull());
  expect(onUrlUpdate.mock.calls.at(-1)?.[0].searchParams.get("keep")).toBe("1");
  expect(input).toHaveValue("");
  expect(input).toHaveFocus();
  expect(screen.getByRole("status")).toHaveTextContent("2곡");
});
