import "@testing-library/jest-dom/vitest";

import { type ComponentProps, createElement } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { HomePhotoCarousel } from "./home-photo-carousel";
vi.mock("next/link", () => ({ default: (props: ComponentProps<"a">) => <a {...props} /> }));
vi.mock("next/image", () => ({
  default: ({ fill: _fill, ...props }: ComponentProps<"img"> & { fill?: boolean }) =>
    createElement("img", props),
}));
const photos = ["하나", "둘", "셋"].map((name) => ({
  src: "/" + name + ".jpg",
  name,
  alt: name,
  position: "center",
}));
let reduced = false;
beforeEach(() => {
  vi.useFakeTimers();
  reduced = false;
  vi.stubGlobal("matchMedia", () => ({
    get matches() {
      return reduced;
    },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it("사진 선택 뒤 재생을 명시하면 호버와 초점 중에도 자동 순환한다", () => {
  render(<HomePhotoCarousel photos={photos} autoPlay />);
  fireEvent.mouseEnter(screen.getByRole("region", { name: "공연 사진" }));
  fireEvent.click(screen.getByRole("button", { name: "2번 사진: 둘" }));
  const play = screen.getByRole("button", { name: "사진 자동 전환 재생" });
  fireEvent.focus(play);
  fireEvent.click(play);
  act(() => {
    vi.advanceTimersByTime(6000);
  });
  expect(screen.getByRole("button", { name: "3번 사진: 셋" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});
it("모션 감소에서는 자동 전환을 멈추고 명시한 재생과 정지는 허용한다", () => {
  reduced = true;
  render(<HomePhotoCarousel photos={photos} autoPlay />);
  expect(screen.getByRole("button", { name: "사진 자동 전환 재생" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "3번 사진: 셋" }));
  act(() => {
    vi.advanceTimersByTime(12000);
  });
  expect(screen.getByRole("button", { name: "3번 사진: 셋" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  fireEvent.click(screen.getByRole("button", { name: "사진 자동 전환 재생" }));
  act(() => {
    vi.advanceTimersByTime(6000);
  });
  expect(screen.getByRole("button", { name: "1번 사진: 하나" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  fireEvent.click(screen.getByRole("button", { name: "사진 자동 전환 일시 정지" }));
  act(() => {
    vi.advanceTimersByTime(12000);
  });
  expect(screen.getByRole("button", { name: "1번 사진: 하나" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});
