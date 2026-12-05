import { expect, it } from "vitest";

import { albumCtaStyle } from "./album-cta-style";

it("밝은 앨범색도 흰 글씨와 4.5:1 이상의 대비를 유지한다", () => {
  for (const color of ["#fff", "#f8e773", "#f19abf", "#08bceb", "#bcaec5"]) {
    const style = albumCtaStyle(color);
    const rgb = style.backgroundColor!.match(/[\da-f]{2}/gi)!.map((hex) => parseInt(hex, 16));
    const linear = rgb.map((value) => {
      const channel = value / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    const luminance = linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
    expect(style.color).toBe("#ffffff");
    expect(1.05 / (luminance + 0.05)).toBeGreaterThanOrEqual(4.5);
  }
});

it("이미 충분히 어두운 앨범색은 보존하고 잘못된 색상도 흰 글씨를 유지한다", () => {
  expect(albumCtaStyle("#183e29")).toEqual({ backgroundColor: "#183e29", color: "#ffffff" });
  expect(albumCtaStyle("#234")).toEqual({ backgroundColor: "#223344", color: "#ffffff" });
  expect(albumCtaStyle("not-a-color")).toEqual({ color: "#ffffff" });
});
