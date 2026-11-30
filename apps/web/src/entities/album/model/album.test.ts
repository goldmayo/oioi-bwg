import type { AlbumDetail } from "@oioi-bwg/contracts/album";
import { expect, it } from "vitest";

import { toAlbumViewModel } from "./album";
it.each([
  ["1st Mini Album: MANITO", "MANITO", "1st Mini Album"],
  ["4th Mini Album CEREMONY", "CEREMONY", "4th Mini Album"],
  ["Japan 1st EP To Be Continued", "To Be Continued", "Japan 1st EP"],
  ["Special LP Beyond the Discord", "Beyond the Discord", "Special LP"],
  [
    "3rd Mini Album:'난 네 편이야, 온 세상이 불협일지라도'",
    "난 네 편이야, 온 세상이 불협일지라도",
    "3rd Mini Album",
  ],
  ["앨범 이름", "앨범 이름", undefined],
])("앨범 원문 %s을 보존하며 표시 제목과 종류를 구분한다", (name, title, format) => {
  const dto: AlbumDetail = {
    id: "01900000-0000-7000-8000-000000000001",
    name,
    slug: "fixture",
    imgUrl: "https://assets.oioibawige.com/images/albums/fixture.webp",
    color: "#ffffff",
    releaseDate: null,
    isVisible: true,
    createdAt: "2026-11-30T00:00:00Z",
    songs: [],
  };
  const model = toAlbumViewModel(dto);
  expect(model.name).toBe(name);
  expect(model.displayTitle).toBe(title);
  expect(model.format).toBe(format);
});
