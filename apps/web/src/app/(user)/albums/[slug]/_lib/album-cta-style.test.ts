import { expect, it } from "vitest";

import { albumCtaStyle } from "./album-cta-style";

it("밝은 앨범 원색을 어둡게 바꾸지 않고 흰 글씨를 사용한다", () => {
  for (const color of ["#f8e773", "#f19abf", "#08bceb", "#bcaec5"]) {
    expect(albumCtaStyle(color)).toEqual({ backgroundColor: color, color: "#ffffff" });
  }
});

it("어두운 색과 축약 색상을 보존하고 잘못된 색상도 흰 글씨를 유지한다", () => {
  expect(albumCtaStyle("#183e29")).toEqual({ backgroundColor: "#183e29", color: "#ffffff" });
  expect(albumCtaStyle("#234")).toEqual({ backgroundColor: "#223344", color: "#ffffff" });
  expect(albumCtaStyle("#fff")).toEqual({ backgroundColor: "#ffffff", color: "#ffffff" });
  expect(albumCtaStyle("not-a-color")).toEqual({ color: "#ffffff" });
});
