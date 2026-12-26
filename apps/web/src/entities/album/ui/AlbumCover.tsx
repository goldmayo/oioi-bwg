"use client";

import { useState } from "react";

import { cn } from "@/shared/lib/utils";

const COVER_BASE = "https://assets.oioibawige.com/images/albums/v1/";
const UPLOAD_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const VARIANT_WIDTHS = /^[1-9]\d{0,3}(?:-[1-9]\d{0,3}){0,3}$/;
const ORIGINAL_NAME = /^([1-9]\d{0,3})\.(?:jpg|png|webp|avif)$/;

// 신규 업로드 경로에 기록된 실제 폭만 사용한다. 기존 표지나 외부 URL의 파생본은 추측하지 않는다.
function coverSrcSet(src: string) {
  if (!src.startsWith(COVER_BASE)) return;
  const path = src.slice(COVER_BASE.length).split("/");
  if (path.length !== 3) return;
  const [id, variants, file] = path;
  const original = ORIGINAL_NAME.exec(file);
  if (!UPLOAD_ID.test(id) || !VARIANT_WIDTHS.test(variants) || !original) return;

  const width = Number(original[1]);
  const widths = variants.split("-").map(Number);
  if (
    width > 1536 ||
    widths.some((value, index) => value >= width || (index > 0 && value <= widths[index - 1]))
  )
    return;

  const directory = src.slice(0, -file.length);
  return [...widths.map((w) => `${directory}${w}.webp ${w}w`), `${src} ${width}w`].join(", ");
}

interface AlbumCoverProps {
  src: string;
  alt: string;
  sizes: string;
  className?: string;
  loading?: "lazy" | "eager";
}

export function AlbumCover({ src, alt, sizes, className, loading = "lazy" }: AlbumCoverProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const srcSet = failedSrc === src ? undefined : coverSrcSet(src);

  // 서버 HTML의 파생본이 hydration 전에 실패하면 React의 onError로는 알 수 없다.
  function checkInitialImage(image: HTMLImageElement | null) {
    if (image?.complete && image.naturalWidth === 0 && image.currentSrc !== src) {
      setFailedSrc(src);
    }
  }

  return (
    // oxlint-disable-next-line nextjs/no-img-element -- 서버에서 만든 파생본을 선택하고 실패하면 정본만 다시 요청한다.
    <img
      key={src}
      ref={srcSet ? checkInitialImage : undefined}
      alt={alt}
      className={cn("absolute inset-0 h-full w-full object-cover", className)}
      loading={loading}
      sizes={srcSet ? sizes : undefined}
      srcSet={srcSet}
      src={src}
      onError={srcSet ? () => setFailedSrc(src) : undefined}
    />
  );
}
