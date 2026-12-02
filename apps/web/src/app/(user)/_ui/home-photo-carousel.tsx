"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

interface Photo {
  src: string;
  name: string;
  alt: string;
  position: string;
}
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
  const [playing, setPlaying] = useState(autoPlay);
  const [interacting, setInteracting] = useState(false);
  const gesture = useRef<{ x: number; y: number; id: number } | null>(null);
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!playing || interacting || reduced.matches || photos.length < 2) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible")
        setIndex((previous) => (previous + 1) % photos.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [playing, interacting, photos.length]);
  if (!photos.length) return null;
  const move = (direction: number) =>
    setIndex((previous) => (previous + direction + photos.length) % photos.length);
  const slogan = slogans[index % 2];

  return (
    <div>
      <section
        aria-label="공연 사진"
        aria-roledescription="캐러셀"
        onMouseEnter={() => setInteracting(true)}
        onMouseLeave={() => setInteracting(false)}
        onFocusCapture={() => setInteracting(true)}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setInteracting(false);
        }}
        className="home-hero relative isolate aspect-[2/1] w-full touch-pan-y overflow-hidden rounded-2xl bg-black text-white md:aspect-auto md:min-h-[430px]"
        onPointerDown={(event) => {
          if (event.isPrimary && event.button === 0)
            gesture.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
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
            className="object-cover transition-opacity duration-300 motion-reduce:transition-none"
            style={{ objectPosition: photo.position, opacity: photoIndex === index ? 1 : 0 }}
          />
        ))}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-linear-to-r from-black/80 via-black/30 to-black/10"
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
              className="bg-primary text-primary-foreground inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-transform active:scale-[0.97]"
            >
              응원법 찾아보기 <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
            <a
              href="#albums"
              className="inline-flex min-h-10 items-center rounded-full border border-white/30 bg-black/25 px-4 text-sm font-medium text-white backdrop-blur-sm transition-colors hover:bg-black/50"
            >
              앨범 둘러보기
            </a>
          </div>
        </div>
        <div className="absolute inset-x-4 bottom-3 flex items-center justify-between gap-2 md:inset-x-10 md:bottom-4">
          <div className="flex items-center md:gap-0.5" aria-label="사진 선택">
            {photos.map((photo, photoIndex) => (
              <button
                key={photo.src}
                type="button"
                aria-label={`${photoIndex + 1}번 사진: ${photo.name}`}
                aria-pressed={index === photoIndex}
                onClick={() => setIndex(photoIndex)}
                className="flex size-6 items-center justify-center rounded-full min-[360px]:size-7"
              >
                <span
                  className={`h-1.5 rounded-full transition-all motion-reduce:transition-none ${index === photoIndex ? "w-5 bg-white" : "w-1.5 bg-white/45"}`}
                />
              </button>
            ))}
          </div>
          <div className="flex items-center">
            <button
              type="button"
              aria-label="이전 사진"
              onClick={() => move(-1)}
              className="hidden size-9 items-center justify-center rounded-full hover:bg-white/15 md:flex"
            >
              <ChevronLeft className="size-4" />
            </button>
            {autoPlay && (
              <button
                type="button"
                aria-label={playing ? "사진 자동 전환 일시 정지" : "사진 자동 전환 재생"}
                onClick={() => setPlaying(!playing)}
                className="flex size-9 items-center justify-center rounded-full hover:bg-white/15"
              >
                {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
              </button>
            )}
            <button
              type="button"
              aria-label="다음 사진"
              onClick={() => move(1)}
              className="hidden size-9 items-center justify-center rounded-full hover:bg-white/15 md:flex"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
        <span className="sr-only" aria-live={playing ? "off" : "polite"}>
          {index + 1} / {photos.length}, {photos[index].name}
        </span>
      </section>
      <div className="mt-3 flex flex-wrap items-center gap-2 md:hidden">
        <Link
          href="/chants"
          className="bg-primary text-primary-foreground inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-transform active:scale-[0.97]"
        >
          응원법 찾아보기 <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
        <a
          href="#albums"
          className="bg-secondary text-secondary-foreground inline-flex min-h-10 items-center rounded-full px-4 text-sm font-medium"
        >
          앨범 둘러보기
        </a>
      </div>
    </div>
  );
}
