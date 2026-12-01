"use client";

import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Image from "next/image";

interface Photo {
  src: string;
  name: string;
  alt: string;
  position: string;
}

export function HomePhotoCarousel({ photos }: { photos: readonly Photo[] }) {
  const [index, setIndex] = useState(0);
  const gesture = useRef<{ x: number; y: number; id: number } | null>(null);
  if (!photos.length) return null;
  const photo = photos[index % photos.length];
  const move = (direction: number) =>
    setIndex((previous) => (previous + direction + photos.length) % photos.length);

  return (
    <figure aria-label="공연 사진" aria-roledescription="캐러셀" className="min-w-0">
      <div
        className="relative aspect-[390/210] touch-pan-y overflow-hidden rounded-xl bg-black md:aspect-[16/10]"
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
        <Image
          src={photo.src}
          alt={photo.alt}
          fill
          sizes="(max-width: 767px) 100vw, 55vw"
          loading="eager"
          fetchPriority="high"
          draggable={false}
          className="object-cover"
          style={{ objectPosition: photo.position }}
        />
      </div>
      <figcaption className="text-muted-foreground flex items-center justify-between gap-3 pt-2 text-xs">
        <span>{photo.name}</span>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            aria-label="이전 사진"
            onClick={() => move(-1)}
            className="bg-card hover:bg-accent focus-visible:outline-ring inline-flex size-9 items-center justify-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <ChevronLeft className="size-4" />
          </button>
          <span aria-live="polite" aria-atomic="true" className="min-w-9 text-center tabular-nums">
            {index + 1} / {photos.length}
          </span>
          <button
            type="button"
            aria-label="다음 사진"
            onClick={() => move(1)}
            className="bg-card hover:bg-accent focus-visible:outline-ring inline-flex size-9 items-center justify-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      </figcaption>
    </figure>
  );
}
