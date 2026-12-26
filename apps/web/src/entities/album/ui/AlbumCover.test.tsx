import "@testing-library/jest-dom/vitest";

import { renderToString } from "react-dom/server";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { AlbumCover } from "./AlbumCover";

const base = "https://assets.oioibawige.com/images/albums";
const upload = `${base}/v1/a5601566-5fb0-4b82-83aa-a662ca7bd072`;
const directory = `${upload}/96-192-384-768`;
const src = `${directory}/1200.jpg`;

afterEach(cleanup);

it.each([
  { complete: true, naturalWidth: 0, fallback: true },
  { complete: true, naturalWidth: 384, fallback: false },
  { complete: false, naturalWidth: 0, fallback: false },
])(
  "hydration 전 이미 실패한 파생본만 정본으로 바꾼다 (%o)",
  ({ complete, naturalWidth, fallback }) => {
    const cover = <AlbumCover src={src} alt="표지" sizes="72px" loading="eager" />;
    const container = document.body.appendChild(document.createElement("div"));
    container.innerHTML = renderToString(cover);
    const image = container.querySelector("img");
    if (!image) throw new Error("서버 HTML에 표지가 없습니다.");
    const candidates = image.getAttribute("srcset");
    expect(candidates).toContain("/384.webp 384w");
    Object.defineProperties(image, {
      complete: { value: complete },
      naturalWidth: { value: naturalWidth },
      currentSrc: { value: `${directory}/384.webp` },
    });

    render(cover, { container, hydrate: true });
    expect(screen.getByRole("img")).toBe(image);
    expect(image.getAttribute("srcset")).toBe(fallback ? null : candidates);
    expect(image).toHaveAttribute("src", src);
  },
);

it("파생본과 정본의 실제 폭을 지정하고 파생본 오류 후 정본만 남긴다", () => {
  const { rerender } = render(<AlbumCover src={src} alt="표지" sizes="72px" />);
  const image = screen.getByRole("img", { name: "표지" });
  expect(image).toHaveAttribute("src", src);
  expect(image).toHaveAttribute("sizes", "72px");
  expect(image).toHaveAttribute(
    "srcset",
    [
      `${directory}/96.webp 96w`,
      `${directory}/192.webp 192w`,
      `${directory}/384.webp 384w`,
      `${directory}/768.webp 768w`,
      `${src} 1200w`,
    ].join(", "),
  );
  fireEvent.error(image);
  expect(image).not.toHaveAttribute("srcset");
  expect(image).not.toHaveAttribute("sizes");
  expect(image).toHaveAttribute("src", src);
  fireEvent.error(image);
  expect(image).not.toHaveAttribute("srcset");

  rerender(<AlbumCover src={`${upload}/96/140.avif`} alt="다른 표지" sizes="56px" />);
  expect(screen.getByRole("img")).toHaveAttribute(
    "srcset",
    `${upload}/96/96.webp 96w, ${upload}/96/140.avif 140w`,
  );
});

it.each([
  `${base}/existing.webp`,
  src.replace("assets.oioibawige.com", "example.org"),
  src.replace("/v1/", "/v2/"),
  src.replace("4b82", "7b82"),
  `${src}?v=1`,
  `${src}#preview`,
  `${upload}/96-192/192.png`,
  `${upload}/192-96/512.png`,
  `${upload}/96-96/512.png`,
  `${upload}/0/512.webp`,
  `${upload}/32-64-96-192-384/512.webp`,
  `${upload}/96/1537.jpg`,
])("기존·외부·형식 불일치 URL은 그대로 표시한다 (%s)", (url) => {
  render(<AlbumCover src={url} alt="표지" sizes="72px" />);
  const image = screen.getByRole("img");
  expect(image).toHaveAttribute("src", url);
  expect(image).not.toHaveAttribute("srcset");
  expect(image).not.toHaveAttribute("sizes");
});
