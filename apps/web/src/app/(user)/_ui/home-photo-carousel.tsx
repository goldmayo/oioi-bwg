"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { Button } from "@/shared/ui/button";

interface Photo {
  src: string;
  name: string;
  alt: string;
  position: string;
}
const motionQuery = "(prefers-reduced-motion: reduce)";
function subscribeToMotion(change: () => void) {
  const media = window.matchMedia(motionQuery);
  media.addEventListener("change", change);
  return () => media.removeEventListener("change", change);
}
const prefersReducedMotion = () => window.matchMedia(motionQuery).matches;
const serverReducedMotion = () => true;

const slogans = [
  ["바위게야,", "오늘은 응원을 하자"],
  ["응원은 자유롭게,", "같이 하면 더 즐겁게"],
];

export function HomePhotoCarousel({
  photos,
  autoPlay = false,
}: {
  photos: readonly Photo[];
  autoPlay?: boolean;
}) {
  const [index, setIndex] = useState(0);
  const [playback, setPlayback] = useState<"auto" | "playing" | "paused">("auto");
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [resumeRequested, setResumeRequested] = useState(false);
  const reduced = useSyncExternalStore(
    subscribeToMotion,
    prefersReducedMotion,
    serverReducedMotion,
  );
  const rotating = playback === "playing" || (playback === "auto" && autoPlay && !reduced);
  const gesture = useRef<{ x: number; y: number; id: number } | null>(null);
  useEffect(() => {
    if (!rotating || (!resumeRequested && (hovered || focused)) || photos.length < 2) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible")
        setIndex((previous) => (previous + 1) % photos.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [rotating, resumeRequested, hovered, focused, photos.length]);
  if (!photos.length) return null;
  const select = (next: number) => {
    setIndex(next);
    setPlayback("paused");
    setResumeRequested(false);
  };
  const move = (direction: number) => select((index + direction + photos.length) % photos.length);
  const slogan = slogans[index % 2];

  return (
    <div className="-mx-5 -mt-6 md:mx-0 md:mt-0">
      <section
        aria-label="공연 사진"
        aria-roledescription="캐러셀"
        onMouseEnter={() => {
          setHovered(true);
          setResumeRequested(false);
        }}
        onMouseLeave={() => setHovered(false)}
        onFocusCapture={() => {
          setFocused(true);
          setResumeRequested(false);
        }}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
        }}
        className="home-hero relative isolate aspect-[2/1] w-full touch-pan-y overflow-hidden bg-black text-white md:aspect-auto md:min-h-[430px] md:rounded-2xl"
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
          if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) move(dx < 0 ? 1 : -1);
        }}
      >
        {photos.map((photo, photoIndex) => (
          <Image
            key={photo.src}
            src={photo.src}
            alt={photoIndex === index ? photo.alt : ""}
            fill
            sizes="(max-width: 767px) 100vw, 1208px"
            loading={photoIndex === 0 ? "eager" : "lazy"}
            draggable={false}
            className="-z-10 scale-[1.015] object-cover blur-[0.6px] transition-opacity duration-300 motion-reduce:transition-none md:scale-100 md:blur-none"
            style={{ objectPosition: photo.position, opacity: photoIndex === index ? 1 : 0 }}
          />
        ))}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-linear-to-r from-black/80 via-black/30 to-black/10"
        />
        <div
          aria-hidden="true"
          className="from-background absolute inset-x-0 bottom-0 h-16 bg-linear-to-t from-10% to-transparent md:hidden"
        />
        <div className="absolute inset-0 flex flex-col justify-center px-6 pt-3 pb-12 md:relative md:min-h-[430px] md:px-12 md:pt-7 md:pb-20">
          <h1
            key={index}
            className="hero-slogan text-[clamp(22px,7.5vw,29px)] leading-[1.3] font-bold tracking-[-0.045em] md:text-[44px]"
          >
            {slogan[0]}
            <br />
            {slogan[1]}
          </h1>
          <div className="mt-6 hidden flex-wrap items-center gap-2 md:flex">
            <Link
              href="/chants"
              className="bg-primary text-primary-foreground inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-[scale,filter] hover:brightness-95 active:brightness-90 motion-safe:active:scale-[0.97] motion-reduce:transition-none"
            >
              응원법 찾아보기
            </Link>
            <a
              href="#albums"
              className="inline-flex min-h-11 items-center rounded-full border border-white/30 bg-black/25 px-4 text-sm font-medium text-white backdrop-blur-sm transition-colors hover:bg-black/50 active:bg-black/60 motion-reduce:transition-none"
            >
              앨범 둘러보기
            </a>
          </div>
        </div>
        <div className="absolute inset-x-4 bottom-3 flex items-center justify-between gap-2 md:inset-x-10 md:bottom-4">
          <div className="flex h-11 items-center gap-2 md:hidden" aria-hidden="true">
            {photos.map((photo, photoIndex) => (
              <span
                key={photo.src}
                className={`h-1.5 rounded-full transition-all motion-reduce:transition-none ${index === photoIndex ? "w-5 bg-white" : "w-1.5 bg-white/45"}`}
              />
            ))}
          </div>
          <div className="hidden items-center gap-0.5 md:flex" aria-label="사진 선택">
            {photos.map((photo, photoIndex) => (
              <button
                key={photo.src}
                type="button"
                aria-label={`${photoIndex + 1}번 사진: ${photo.name}`}
                aria-pressed={index === photoIndex}
                onClick={() => select(photoIndex)}
                className="flex size-11 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white active:bg-white/20"
              >
                <span
                  className={`h-1.5 rounded-full transition-all motion-reduce:transition-none ${index === photoIndex ? "w-5 bg-white" : "w-1.5 bg-white/45"}`}
                />
              </button>
            ))}
          </div>
          <div className="flex items-center">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="이전 사진"
              onClick={() => move(-1)}
              className="size-11 rounded-full text-white hover:bg-white/15 hover:text-white active:bg-white/20 aria-pressed:active:bg-white/20"
            >
              <ChevronLeft className="size-4" />
            </Button>
            {autoPlay && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={rotating ? "사진 자동 전환 일시 정지" : "사진 자동 전환 재생"}
                aria-pressed={rotating}
                onClick={() => {
                  setPlayback(rotating ? "paused" : "playing");
                  setResumeRequested(!rotating);
                }}
                className="size-11 rounded-full text-white hover:bg-white/15 hover:text-white active:bg-white/20 aria-pressed:active:bg-white/20"
              >
                {rotating ? <Pause className="size-4" /> : <Play className="size-4" />}
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="다음 사진"
              onClick={() => move(1)}
              className="size-11 rounded-full text-white hover:bg-white/15 hover:text-white active:bg-white/20 aria-pressed:active:bg-white/20"
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>
        <span className="sr-only" aria-live={rotating ? "off" : "polite"}>
          {index + 1} / {photos.length}, {photos[index].name}
        </span>
      </section>
    </div>
  );
}
