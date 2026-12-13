"use client";

import { useRef, useState } from "react";

interface ImageSource {
  url: string;
  width: number;
  height: number;
}
interface CarouselImage {
  id: string;
  image: ImageSource & { variants?: readonly ImageSource[] };
  alt: string;
  href: string | null;
}

/** 수동 탐색만 제공하며 컨테이너의 폭에 맞춰 이미지 전체를 보여준다. */
export function ImageCarousel({
  items,
  label,
  preview = false,
  eager = false,
  sizes = "auto, 100vw",
}: {
  items: readonly CarouselImage[];
  label: string;
  preview?: boolean;
  eager?: boolean;
  sizes?: string;
}) {
  const [activeId, setActiveId] = useState(items[0]?.id);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);
  const gesture = useRef<{ x: number; y: number; id: number } | null>(null);
  const swiped = useRef(false);
  if (!items.length) return null;
  const index = Math.max(
    0,
    items.findIndex((item) => item.id === activeId),
  );
  const item = items[index];
  const useVariants = item.image.variants && fallbackUrl !== item.image.url;
  const move = (direction: number) =>
    setActiveId(items[(index + direction + items.length) % items.length].id);
  const picture =
    failedUrl === item.image.url ? (
      <div
        role="img"
        aria-label={item.alt}
        className="text-muted-foreground flex h-full items-center justify-center px-6 text-center text-sm"
      >
        이미지를 불러오지 못했어요. {item.alt}
      </div>
    ) : (
      <img
        src={item.image.url}
        srcSet={
          useVariants
            ? item.image.variants?.map(({ url, width }) => `${url} ${width}w`).join(", ")
            : undefined
        }
        sizes={useVariants ? sizes : undefined}
        width={item.image.width}
        height={item.image.height}
        alt={item.alt}
        draggable={false}
        loading={eager && index === 0 ? "eager" : "lazy"}
        fetchPriority={eager && index === 0 ? "high" : "auto"}
        decoding="async"
        className="h-full w-full object-contain"
        onError={() =>
          useVariants ? setFallbackUrl(item.image.url) : setFailedUrl(item.image.url)
        }
      />
    );
  return (
    <section aria-label={label} aria-roledescription="캐러셀" className="min-w-0">
      <div
        className="bg-muted/30 relative overflow-hidden rounded-lg border"
        style={{ aspectRatio: "8 / 3", touchAction: "pan-y" }}
        onPointerDown={(event) => {
          swiped.current = false;
          if (event.isPrimary && event.button === 0)
            gesture.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
        }}
        onPointerCancel={() => {
          gesture.current = null;
        }}
        onPointerUp={(event) => {
          const start = gesture.current;
          gesture.current = null;
          if (!start || start.id !== event.pointerId || items.length < 2) return;
          const dx = event.clientX - start.x;
          const dy = event.clientY - start.y;
          if (Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
            swiped.current = true;
            move(dx < 0 ? 1 : -1);
          }
        }}
        onClickCapture={(event) => {
          if (swiped.current) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
      >
        <div
          role="group"
          aria-roledescription="슬라이드"
          aria-label={`${index + 1} / ${items.length}`}
          className="absolute inset-0"
        >
          {item.href && !preview ? (
            <a
              href={item.href}
              className="focus-visible:outline-ring block h-full focus-visible:outline-2 focus-visible:-outline-offset-4"
            >
              {picture}
            </a>
          ) : (
            picture
          )}
        </div>
      </div>
      {items.length > 1 && (
        <div className="mt-2 flex items-center justify-center gap-3">
          <button
            type="button"
            aria-label="이전 이미지"
            onClick={() => move(-1)}
            className="hover:bg-accent focus-visible:ring-ring rounded-md border px-4 py-2 text-lg focus-visible:ring-2"
          >
            ←
          </button>
          <span
            aria-live="polite"
            aria-atomic="true"
            className="text-muted-foreground min-w-12 text-center text-sm tabular-nums"
          >
            {index + 1} / {items.length}
          </span>
          <button
            type="button"
            aria-label="다음 이미지"
            onClick={() => move(1)}
            className="hover:bg-accent focus-visible:ring-ring rounded-md border px-4 py-2 text-lg focus-visible:ring-2"
          >
            →
          </button>
        </div>
      )}
    </section>
  );
}
