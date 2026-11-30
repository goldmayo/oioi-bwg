import "@testing-library/jest-dom/vitest";

import { renderToString } from "react-dom/server";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import type { Album } from "@/entities/album";

import { AlbumDetail } from "./album-detail";
vi.mock("next/image", () => ({
  default: ({ alt }: { alt: string }) => <span role="img" aria-label={alt} />,
}));
afterEach(cleanup);
const album: Album = {
  name: "1st Mini Album: MANITO",
  displayTitle: "MANITO",
  format: "1st Mini Album",
  imageSlug: "manito",
  imgUrl: "https://assets.oioibawige.com/images/albums/manito.webp",
  color: "#e85a9a",
  songs: [{ title: "고민중독", slug: "t-b-h", youtubeId: "fixture", isTitle: true }],
};
it("직접 URL의 서버 HTML에 앨범 정보와 곡 링크를 포함하고 대화상자를 만들지 않는다", () => {
  const html = renderToString(<AlbumDetail album={album} />);
  expect(html).toContain('href="/songs/t-b-h"');
  expect(html).toContain("MANITO");
  expect(html).not.toContain('role="dialog"');
});
it("홈과 재생 화면으로 일반 링크를 제공하고 전체 제목과 타이틀 표시를 보존한다", () => {
  render(<AlbumDetail album={album} />);
  expect(screen.getByRole("heading", { name: "MANITO", level: 1 })).toBeVisible();
  expect(screen.getByRole("link", { name: "홈" })).toHaveAttribute("href", "/");
  expect(screen.getByRole("link", { name: /고민중독/ })).toHaveAttribute("href", "/songs/t-b-h");
  expect(screen.getByText("TITLE")).toBeVisible();
  expect(screen.queryByRole("dialog")).toBeNull();
});
