"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ArrowRight, Pause, Play } from "lucide-react";
import Link from "next/link";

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
  const [playing, setPlaying] = useState(true);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [inView, setInView] = useState(false);
  const card = useRef<HTMLElement>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const reduced = useSyncExternalStore(
    subscribeToMotion,
    prefersReducedMotion,
    serverReducedMotion,
  );
  const autoPlay = playing && !reduced;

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
    if (!autoPlay || hovered || focused || !inView) return;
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
  }, [autoPlay, hovered, focused, inView]);

  const select = (next: number) => {
    setPlaying(false);
    setIndex(next);
  };

  return (
    <aside
      ref={card}
      aria-label="서비스 소개"
      aria-roledescription="캐러셀"
      className="bg-intro-surface text-intro-foreground flex flex-col rounded-xl p-6 md:p-7"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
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
            className={`col-start-1 row-start-1 transition-opacity duration-300 motion-reduce:transition-none ${index === slideIndex ? "opacity-100" : "pointer-events-none opacity-0"}`}
          >
            <h2 className="text-xl leading-snug font-semibold tracking-tight break-keep whitespace-pre-line">
              {slide.title}
            </h2>
            <p className="text-intro-muted mt-4 text-sm leading-6 break-keep whitespace-pre-line">
              {slide.body}
            </p>
          </div>
        ))}
      </div>
      <Link
        href="/chants"
        className="text-intro-link mt-4 inline-flex min-h-10 items-center gap-2 self-start text-sm font-medium"
      >
        응원법 살펴보기 <ArrowRight aria-hidden="true" className="size-4" />
      </Link>
      <div className="mt-auto flex items-center justify-between pt-4">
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
              aria-pressed={index === slideIndex}
              onClick={() => select(slideIndex)}
              className="focus-visible:outline-intro-link flex size-11 items-center justify-center rounded-full md:size-9"
            >
              <span
                aria-hidden="true"
                className={`size-6 rounded-full ${slide.color} ${index === slideIndex ? "ring-intro-link ring-offset-intro-surface ring-2 ring-offset-2" : ""}`}
              />
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-label={
            reduced
              ? "모션 감소 설정으로 소개 자동 전환 꺼짐"
              : playing
                ? "소개 자동 전환 일시 정지"
                : "소개 자동 전환 재생"
          }
          disabled={reduced}
          onClick={() => setPlaying((current) => !current)}
          className="text-intro-link focus-visible:outline-intro-link flex size-11 items-center justify-center rounded-full disabled:opacity-50 md:size-9"
        >
          {autoPlay ? (
            <Pause aria-hidden="true" className="size-4" />
          ) : (
            <Play aria-hidden="true" className="size-4" />
          )}
        </button>
      </div>
    </aside>
  );
}
