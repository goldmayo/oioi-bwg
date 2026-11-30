import { type ReactNode, useEffect } from "react";
import type { PublicHomeCarousel } from "@oioi-bwg/contracts/home-carousel";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { CarouselApi } from "@/shared/ui/carousel";

import { HomeConcertCarousel } from "./home-concert-carousel";

const fixture = vi.hoisted(() => ({
  autoplay: { play: vi.fn(), stop: vi.fn(), reset: vi.fn() },
  listeners: new Map<string, () => void>(),
  scrollTo: vi.fn(),
}));
vi.mock("embla-carousel-autoplay", () => ({ default: () => fixture.autoplay }));
vi.mock("next/image", () => ({
  default: ({ alt }: { alt: string }) => <span role="img" aria-label={alt} />,
}));
vi.mock("@/shared/ui/carousel", () => {
  const api = {
    on: (name: string, callback: () => void) => fixture.listeners.set(name, callback),
    off: (name: string) => fixture.listeners.delete(name),
    selectedScrollSnap: () => 0,
    scrollTo: fixture.scrollTo,
  } as unknown as CarouselApi;
  return {
    Carousel: ({
      children,
      setApi,
    }: {
      children: ReactNode;
      setApi: (api: CarouselApi) => void;
    }) => {
      useEffect(() => setApi(api), [setApi]);
      return <div>{children}</div>;
    },
    CarouselContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    CarouselItem: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  };
});
const items: PublicHomeCarousel["items"] = [0, 1].map((index) => ({
  id: "01900000-0000-7000-8000-00000000000" + index,
  image: {
    url: "https://assets.oioibawige.com/images/concert-" + index + ".webp",
    width: 1280,
    height: 720,
  },
  alt: "공연 " + (index + 1),
  href: null,
}));
let intersect: (entries: { isIntersecting: boolean }[]) => void;
beforeEach(() => {
  vi.clearAllMocks();
  fixture.listeners.clear();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: typeof intersect) {
        intersect = callback;
      }
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("사용자 일시정지는 드래그 종료와 화면 재진입 후에도 유지하고 명시적으로 재개한다", () => {
  render(<HomeConcertCarousel items={items} />);
  expect(fixture.autoplay.play).toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "사진 자동 넘김 일시정지" }));
  fixture.autoplay.play.mockClear();
  act(() => {
    fixture.listeners.get("pointerUp")?.();
    intersect([{ isIntersecting: false }]);
    intersect([{ isIntersecting: true }]);
  });
  expect(fixture.autoplay.play).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "사진 자동 넘김 재개" }));
  expect(fixture.autoplay.play).toHaveBeenCalled();
});
it("화면 밖과 비활성 탭에서는 멈추고 다시 보일 때 재개한다", () => {
  render(<HomeConcertCarousel items={items} />);
  fixture.autoplay.stop.mockClear();
  act(() => intersect([{ isIntersecting: false }]));
  expect(fixture.autoplay.stop).toHaveBeenCalled();
  fixture.autoplay.play.mockClear();
  act(() => intersect([{ isIntersecting: true }]));
  expect(fixture.autoplay.play).toHaveBeenCalled();
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  fixture.autoplay.stop.mockClear();
  fireEvent(document, new Event("visibilitychange"));
  expect(fixture.autoplay.stop).toHaveBeenCalled();
  hidden.mockReturnValue(false);
  fixture.autoplay.play.mockClear();
  fireEvent(document, new Event("visibilitychange"));
  expect(fixture.autoplay.play).toHaveBeenCalled();
});
it("모션 감소 설정에서는 자동 넘김 없이 사진을 수동으로 선택할 수 있다", () => {
  vi.spyOn(window, "matchMedia").mockReturnValue({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  } as unknown as MediaQueryList);
  render(<HomeConcertCarousel items={items} />);
  expect(fixture.autoplay.play).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "사진 2 · 공연 2" }));
  expect(fixture.scrollTo).toHaveBeenCalledWith(1);
  act(() => fixture.listeners.get("pointerUp")?.());
  expect(fixture.autoplay.play).not.toHaveBeenCalled();
});
it("사진 한 장에는 넘김과 재생 컨트롤을 만들지 않는다", () => {
  render(<HomeConcertCarousel items={items.slice(0, 1)} />);
  expect(screen.queryByRole("button")).toBeNull();
  expect(fixture.autoplay.play).not.toHaveBeenCalled();
});
