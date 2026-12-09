"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";

import { Button } from "@/shared/ui/button";

import { serviceIntroSlides } from "../_config/service-intro-slides";

const motionQuery = "(prefers-reduced-motion: reduce)";
function subscribeToMotion(change: () => void) {
  const media = window.matchMedia(motionQuery);
  media.addEventListener("change", change);
  return () => media.removeEventListener("change", change);
}
const prefersReducedMotion = () => window.matchMedia(motionQuery).matches;
const serverReducedMotion = () => true;

export function ServiceIntroCard() {
  const [index, setIndex] = useState(0);
  const [manuallySelected, setManuallySelected] = useState(false);
  const [focused, setFocused] = useState(false);
  const [inView, setInView] = useState(false);
  const gesture = useRef<{ x: number; y: number; id: number } | null>(null);
  const card = useRef<HTMLElement>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const reduced = useSyncExternalStore(
    subscribeToMotion,
    prefersReducedMotion,
    serverReducedMotion,
  );
  const autoPlay = !manuallySelected && !reduced;

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting && entry.intersectionRatio >= 0.5),
      {
        threshold: 0.5,
      },
    );
    if (card.current) observer.observe(card.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!autoPlay || focused || !inView) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const restart = () => {
      clearInterval(timer);
      if (document.visibilityState === "visible") {
        timer = setInterval(
          () => setIndex((current) => (current + 1) % serviceIntroSlides.length),
          8000,
        );
      }
    };
    restart();
    document.addEventListener("visibilitychange", restart);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", restart);
    };
  }, [autoPlay, focused, inView]);

  const select = (next: number) => {
    setManuallySelected(true);
    setIndex(next);
  };

  return (
    <aside
      ref={card}
      aria-label="서비스 소개"
      aria-roledescription="캐러셀"
      className="bg-intro-surface text-intro-foreground flex touch-pan-y flex-col rounded-xl p-6 md:p-7"
      onFocusCapture={() => {
        setFocused(true);
      }}
      onPointerDown={(event) => {
        if (
          !event.isPrimary ||
          event.button !== 0 ||
          (event.target as Element).closest("a, button")
        )
          return;
        gesture.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerCancel={() => {
        gesture.current = null;
      }}
      onPointerUp={(event) => {
        const start = gesture.current;
        gesture.current = null;
        if (!start || start.id !== event.pointerId) return;
        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) {
          select((index + (dx < 0 ? 1 : 3)) % serviceIntroSlides.length);
        }
      }}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
    >
      <div className="grid" aria-live={autoPlay ? "off" : "polite"} aria-atomic="true">
        {serviceIntroSlides.map((slide, slideIndex) => (
          <div
            key={slide.member}
            role="group"
            aria-roledescription="슬라이드"
            aria-label={`${slideIndex + 1} / 4 · ${slide.song}`}
            aria-hidden={index !== slideIndex}
            className="intro-slide col-start-1 row-start-1"
          >
            <h2 className="text-lg leading-snug font-semibold tracking-tight break-keep whitespace-pre-line">
              {slide.title}
            </h2>
            <p className="text-intro-muted mt-4 text-sm leading-6 break-keep">{slide.body}</p>
          </div>
        ))}
      </div>
      <Button
        asChild
        variant="link"
        className="text-intro-link focus-visible:outline-intro-foreground focus-visible:ring-intro-foreground/40 mt-4 min-h-11 self-start px-0 font-semibold underline decoration-1 underline-offset-4 hover:decoration-2 active:opacity-70"
      >
        <Link href="/chants">응원법 살펴보기</Link>
      </Button>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-4">
        <div
          role="group"
          aria-label="QWER 소개 문구 선택"
          className="-ml-2 flex"
          onKeyDown={(event) => {
            let next = index;
            if (event.key === "ArrowRight") next = (index + 1) % 4;
            else if (event.key === "ArrowLeft") next = (index + 3) % 4;
            else if (event.key === "Home") next = 0;
            else if (event.key === "End") next = 3;
            else return;
            event.preventDefault();
            select(next);
            buttons.current[next]?.focus();
          }}
        >
          {serviceIntroSlides.map((slide, slideIndex) => (
            <button
              key={slide.member}
              ref={(button) => {
                buttons.current[slideIndex] = button;
              }}
              type="button"
              aria-label={`${slide.member} · ${slide.song}`}
              title="직접 선택하면 자동 넘김이 멈춰요"
              aria-pressed={index === slideIndex}
              onClick={() => select(slideIndex)}
              className="group focus-visible:outline-intro-foreground flex size-11 items-center justify-center rounded-full"
            >
              <span
                aria-hidden="true"
                className={`size-6 rounded-full transition-[scale,box-shadow] duration-150 motion-safe:group-hover:scale-105 motion-safe:group-active:scale-90 motion-reduce:transition-none ${slide.color} ${index === slideIndex ? "ring-intro-foreground/70 ring-offset-intro-surface ring-2 ring-offset-2" : ""}`}
              />
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
}
