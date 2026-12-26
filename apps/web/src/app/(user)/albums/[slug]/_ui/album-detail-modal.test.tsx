import "@testing-library/jest-dom/vitest";

import { renderToString } from "react-dom/server";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { Album } from "@/entities/album";

import { AlbumDetailModal } from "./album-detail-modal";

const { push, timeline, complete } = vi.hoisted(() => {
  const complete = { current: () => {} };
  return {
    push: vi.fn(),
    complete,
    timeline: vi.fn((options: { onComplete: () => void }) => {
      complete.current = options.onComplete;
      return { to: vi.fn().mockReturnThis() };
    }),
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@gsap/react", () => ({
  useGSAP: () => ({ contextSafe: (callback: () => void) => callback }),
}));
vi.mock("gsap", () => ({ default: { timeline, killTweensOf: vi.fn() } }));

const album: Album = {
  name: "테스트 앨범",
  imageSlug: "fixture",
  imgUrl: "https://assets.example.test/fixture.webp",
  color: "#5942bc",
  songs: [{ title: "수록곡", slug: "fixture", youtubeId: "fixture", isTitle: true }],
};
beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

it("직접 URL의 서버 HTML에 앨범과 곡 링크를 포함한다", () => {
  const html = renderToString(<AlbumDetailModal album={album} />);
  expect(html).toContain(album.name);
  expect(html).toContain('href="/songs/fixture"');
  expect(html).toContain('role="dialog"');
  expect(html).toContain(`src="${album.imgUrl}"`);
  expect(html).toContain('loading="eager"');
});

it("모달의 서버 HTML은 모바일과 데스크톱에서 표지 높이까지 고려한다", () => {
  const imgUrl =
    "https://assets.oioibawige.com/images/albums/v1/a5601566-5fb0-4b82-83aa-a662ca7bd072/96-192-384-768/1536.webp";
  const html = renderToString(<AlbumDetailModal album={{ ...album, imgUrl }} />);
  const image = new DOMParser().parseFromString(html, "text/html").images[0];
  expect(image.getAttribute("srcset")).toContain(`${imgUrl} 1536w`);
  expect(image.getAttribute("sizes")).toBe(
    "(min-width: 48rem) max(85vh, min(28.8rem, 45vw - 2.25rem)), max(35vh, 100vw - 2rem)",
  );
});

it("앨범 이름과 곡 링크를 유지하고 Escape 중복 요청도 퇴장 완료 후 한 번만 닫는다", async () => {
  const onClose = vi.fn();
  render(<AlbumDetailModal album={album} onClose={onClose} />);
  expect(await screen.findByRole("dialog", { name: album.name })).toBeVisible();
  expect(screen.getByRole("link", { name: /수록곡/ })).toHaveAttribute("href", "/songs/fixture");
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  expect(timeline).toHaveBeenCalledOnce();
  expect(onClose).not.toHaveBeenCalled();
  act(() => complete.current());
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(onClose).toHaveBeenCalledOnce();
  expect(push).not.toHaveBeenCalled();
});

it("직접 진입의 닫기 버튼은 퇴장 완료 뒤 기존 홈 push를 유지한다", async () => {
  render(<AlbumDetailModal album={album} />);
  fireEvent.click(await screen.findByRole("button", { name: "앨범 상세 닫기" }));
  expect(push).not.toHaveBeenCalled();
  act(() => complete.current());
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(push).toHaveBeenCalledExactlyOnceWith("/", { scroll: false });
});
