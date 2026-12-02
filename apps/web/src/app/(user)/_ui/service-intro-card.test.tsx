import "@testing-library/jest-dom/vitest";

import type { ComponentProps } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ServiceIntroCard } from "./service-intro-card";

vi.mock("next/link", () => ({ default: (props: ComponentProps<"a">) => <a {...props} /> }));

let reduced = false;
let pageVisible = true;
let intersect: (visible: boolean) => void;
beforeEach(() => {
  vi.useFakeTimers();
  reduced = false;
  pageVisible = true;
  vi.stubGlobal("matchMedia", () => ({
    get matches() {
      return reduced;
    },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() =>
    pageVisible ? "visible" : "hidden",
  );
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(
        callback: (entries: { isIntersecting: boolean; intersectionRatio: number }[]) => void,
      ) {
        intersect = (visible) =>
          callback([{ isIntersecting: visible, intersectionRatio: visible ? 1 : 0 }]);
      }
      observe() {
        intersect(true);
      }
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const advance = () =>
  act(() => {
    vi.advanceTimersByTime(8000);
  });
const selected = (name: string) =>
  expect(screen.getByRole("button", { name })).toHaveAttribute("aria-pressed", "true");

it("네 멤버 점이 각 문구를 선택하고 응원법 CTA를 유지한다", () => {
  render(<ServiceIntroCard />);
  const cases = [
    ["Q · 불꽃놀이", "좋아한다는 말이, 함성으로 터지는 순간."],
    ["W · 대관람차", "다음에 만날 때는, 함께 외칠 수 있게."],
    ["E · Yours Sincerely", "내게 힘이 됐던 노래에, 이번엔 내가 힘이 될게."],
    ["R · D-Day", "이어폰으로 듣던 노래를, 너와 내가 외치는 날."],
  ];
  for (const [name, title] of cases) {
    fireEvent.click(screen.getByRole("button", { name }));
    selected(name);
    expect(screen.getByRole("heading")).toHaveTextContent(title);
    expect(screen.getAllByRole("heading")).toHaveLength(1);
  }
  expect(screen.getByRole("link", { name: "응원법 살펴보기" })).toHaveAttribute("href", "/chants");
});

it("보이는 카드만 자동 순환하고 읽는 동안과 숨겨진 페이지에서는 멈춘다", () => {
  render(<ServiceIntroCard />);
  act(() => intersect(false));
  advance();
  selected("Q · 불꽃놀이");
  act(() => intersect(true));
  advance();
  selected("W · 대관람차");
  const card = screen.getByRole("complementary", { name: "서비스 소개" });
  fireEvent.mouseEnter(card);
  advance();
  selected("W · 대관람차");
  fireEvent.mouseLeave(card);
  pageVisible = false;
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  advance();
  selected("W · 대관람차");
  pageVisible = true;
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  advance();
  selected("E · Yours Sincerely");
  const cta = screen.getByRole("link", { name: "응원법 살펴보기" });
  fireEvent.focus(cta);
  advance();
  selected("E · Yours Sincerely");
  fireEvent.blur(cta, { relatedTarget: document.body });
  advance();
  selected("R · D-Day");
  fireEvent.click(screen.getByRole("button", { name: "소개 자동 전환 일시 정지" }));
  advance();
  selected("R · D-Day");
});

it("키보드 선택은 초점을 옮기고 자동 전환을 명시적으로 멈춘다", () => {
  render(<ServiceIntroCard />);
  fireEvent.keyDown(screen.getByRole("button", { name: "Q · 불꽃놀이" }), { key: "End" });
  selected("R · D-Day");
  expect(screen.getByRole("button", { name: "R · D-Day" })).toHaveFocus();
  advance();
  selected("R · D-Day");
  fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
  selected("Q · 불꽃놀이");
  expect(screen.getByRole("button", { name: "소개 자동 전환 재생" })).toBeVisible();
});

it("모션 감소 설정에서는 자동 순환하지 않고 점 선택을 사용할 수 있다", () => {
  reduced = true;
  render(<ServiceIntroCard />);
  expect(
    screen.getByRole("button", { name: "모션 감소 설정으로 소개 자동 전환 꺼짐" }),
  ).toBeDisabled();
  advance();
  selected("Q · 불꽃놀이");
  fireEvent.click(screen.getByRole("button", { name: "E · Yours Sincerely" }));
  advance();
  selected("E · Yours Sincerely");
});
