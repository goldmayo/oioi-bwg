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
  vi.stubGlobal(
    "PointerEvent",
    class extends MouseEvent {
      pointerId: number;
      pointerType: string;
      isPrimary: boolean;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 1;
        this.pointerType = init.pointerType ?? "touch";
        this.isPrimary = init.isPrimary ?? true;
      }
    },
  );
  HTMLElement.prototype.setPointerCapture = vi.fn();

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
    ["Q · 고민중독", "거울 앞에서 연습하던 그 말, 이번엔 크게 외쳐요."],
    ["W · 가짜 아이돌", "무대 위 피어난 진심을 지금, 소리 높여 응원해요."],
    ["E · 불꽃놀이", "오늘 공연의 하이라이트는 함께 외친 그 순간이에요"],
    ["R · 별의 하모니", "서툴러도 괜찮아요 함께 외칠 준비 됐나요?"],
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
  selected("Q · 고민중독");
  act(() => intersect(true));
  advance();
  selected("W · 가짜 아이돌");
  const card = screen.getByRole("complementary", { name: "서비스 소개" });
  fireEvent.mouseEnter(card);
  advance();
  selected("W · 가짜 아이돌");
  fireEvent.mouseLeave(card);
  pageVisible = false;
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  advance();
  selected("W · 가짜 아이돌");
  pageVisible = true;
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  advance();
  selected("E · 불꽃놀이");
  const cta = screen.getByRole("link", { name: "응원법 살펴보기" });
  fireEvent.focus(cta);
  advance();
  selected("E · 불꽃놀이");
  fireEvent.blur(cta, { relatedTarget: document.body });
  advance();
  selected("R · 별의 하모니");
  fireEvent.click(screen.getByRole("button", { name: "소개 문구 자동 넘김" }));
  advance();
  selected("R · 별의 하모니");
});

it("키보드 선택은 초점을 옮기고 자동 전환을 명시적으로 멈춘다", () => {
  render(<ServiceIntroCard />);
  fireEvent.keyDown(screen.getByRole("button", { name: "Q · 고민중독" }), { key: "End" });
  selected("R · 별의 하모니");
  expect(screen.getByRole("button", { name: "R · 별의 하모니" })).toHaveFocus();
  advance();
  selected("R · 별의 하모니");
  fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
  selected("Q · 고민중독");
  expect(screen.getByRole("button", { name: "소개 문구 자동 넘김" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
});

it("모션 감소에서는 자동 시작하지 않고 직접 누르면 넘김과 정지가 동작한다", () => {
  reduced = true;
  render(<ServiceIntroCard />);
  const toggle = screen.getByRole("button", { name: "소개 문구 자동 넘김" });
  expect(toggle).toBeEnabled();
  expect(toggle).toHaveAttribute("aria-pressed", "false");
  advance();
  selected("Q · 고민중독");
  fireEvent.focus(toggle);
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-pressed", "true");
  advance();
  selected("W · 가짜 아이돌");
  fireEvent.click(toggle);
  advance();
  selected("W · 가짜 아이돌");
  fireEvent.click(screen.getByRole("button", { name: "E · 불꽃놀이" }));
  advance();
  selected("E · 불꽃놀이");
});

it("재생을 누르면 버튼에 초점과 마우스가 남아 있어도 다시 순환한다", () => {
  render(<ServiceIntroCard />);
  const card = screen.getByRole("complementary", { name: "서비스 소개" });
  fireEvent.mouseEnter(card);
  fireEvent.click(screen.getByRole("button", { name: "W · 가짜 아이돌" }));
  const play = screen.getByRole("button", { name: "소개 문구 자동 넘김" });
  fireEvent.focus(play);
  fireEvent.click(play);
  advance();
  selected("E · 불꽃놀이");
});

it("본문의 가로 스와이프만 문구를 바꾸고 세로 스크롤과 CTA 탭은 유지한다", () => {
  render(<ServiceIntroCard />);
  const card = screen.getByRole("complementary", { name: "서비스 소개" });
  fireEvent.pointerDown(card, { clientX: 250, clientY: 100 });
  fireEvent.pointerUp(card, { clientX: 245, clientY: 220 });
  selected("Q · 고민중독");
  fireEvent.pointerDown(card, { clientX: 250, clientY: 100 });
  fireEvent.pointerUp(card, { clientX: 100, clientY: 110 });
  selected("W · 가짜 아이돌");
  const cta = screen.getByRole("link", { name: "응원법 살펴보기" });
  fireEvent.pointerDown(cta, { clientX: 250, clientY: 100 });
  fireEvent.pointerUp(cta, { clientX: 100, clientY: 110 });
  selected("W · 가짜 아이돌");
});
