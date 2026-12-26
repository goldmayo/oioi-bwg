import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";

import { ResponsiveAlbumList } from "./responsive-album-list";

it("홈 서버 HTML은 두 레이아웃의 표지 후보를 제공하되 숨은 레이아웃을 미리 로드하지 않는다", () => {
  const album = {
    name: "테스트 앨범",
    imageSlug: "test",
    imgUrl:
      "https://assets.oioibawige.com/images/albums/v1/a5601566-5fb0-4b82-83aa-a662ca7bd072/96-192-384/768.png",
    color: "#000000",
    songs: [],
  };
  const html = renderToString(<ResponsiveAlbumList albums={[album]} />);
  const images = new DOMParser().parseFromString(html, "text/html").images;
  expect(images).toHaveLength(2);
  for (const image of Array.from(images)) {
    expect(image.getAttribute("loading")).toBe("lazy");
    expect(image.getAttribute("srcset")).toContain("/192.webp 192w");
    expect(image.getAttribute("srcset")).toContain(`${album.imgUrl} 768w`);
  }
  expect(images[0].getAttribute("sizes")).toBe("72px");
  expect(images[1].getAttribute("sizes")).toContain("(min-width: 48rem) 22rem");
  expect(html).not.toContain('rel="preload"');
});
