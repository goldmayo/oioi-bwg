"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";

import type { Album } from "@/entities/album";

import { Button } from "@/shared/ui/button";

import { AlbumCard } from "./album-card";

interface ResponsiveAlbumListProps {
  albums: Album[];
}

const SHELF_POSITION_KEY = "home-album-shelf-scroll";

/**
 * 사용자 홈 전용 앨범 목록 컨테이너.
 * 모든 화면에서 한 줄로 넘기며, 마우스·키보드 탐색도 지원한다.
 */
export function ResponsiveAlbumList({ albums }: ResponsiveAlbumListProps) {
  const shelfRef = useRef<HTMLDivElement>(null);
  const positionRef = useRef(0);
  const gesture = useRef<{ x: number; y: number; left: number; id: number } | null>(null);
  const dragged = useRef(false);
  const [dragging, setDragging] = useState(false);
  const [edges, setEdges] = useState({ start: true, end: true });
  const updateEdges = (shelf: HTMLDivElement) => {
    positionRef.current = shelf.scrollLeft;
    const start = shelf.scrollLeft <= 1;
    const end = shelf.scrollWidth - shelf.clientWidth - shelf.scrollLeft <= 1;
    setEdges((previous) =>
      previous.start === start && previous.end === end ? previous : { start, end },
    );
  };
  const scrollShelf = (direction: number, edge?: "start" | "end") => {
    const shelf = shelfRef.current;
    if (!shelf) return;
    const step = Math.max(shelf.clientWidth * 0.8, 160);
    shelf.scrollTo({
      left:
        edge === "start"
          ? 0
          : edge === "end"
            ? shelf.scrollWidth
            : shelf.scrollLeft + direction * step,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  };
  useLayoutEffect(() => {
    const shelf = shelfRef.current;
    if (!shelf) return;
    try {
      const saved = Number(sessionStorage.getItem(SHELF_POSITION_KEY));
      if (Number.isFinite(saved) && saved > 0) shelf.scrollLeft = saved;
      positionRef.current = shelf.scrollLeft;
    } catch {
      // 저장소를 사용할 수 없어도 앨범 탐색은 계속할 수 있다.
    }
    updateEdges(shelf);
    const observer = new ResizeObserver(() => updateEdges(shelf));
    observer.observe(shelf);
    return () => {
      observer.disconnect();
      try {
        sessionStorage.setItem(SHELF_POSITION_KEY, String(positionRef.current));
      } catch {
        // 위치 복원은 선택적인 화면 상태다.
      }
    };
  }, [albums.length]);

  return (
    <>
      <div className="mb-3 flex min-h-11 items-center justify-between gap-4 md:mb-4 md:min-h-0">
        <h2 id="albums-title" className="text-xl font-semibold tracking-tight">
          앨범에서 찾아보기
        </h2>
        <div className="hidden items-center gap-2 md:flex">
          <span className="text-muted-foreground mr-1 text-xs">{albums.length}개 앨범</span>
          <div className="flex">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="이전 앨범"
              aria-controls="home-album-shelf"
              disabled={edges.start}
              onClick={() => scrollShelf(-1)}
              className="text-muted-foreground size-11 cursor-pointer disabled:opacity-25"
            >
              <ChevronLeft aria-hidden="true" className="size-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="다음 앨범"
              aria-controls="home-album-shelf"
              disabled={edges.end}
              onClick={() => scrollShelf(1)}
              className="text-muted-foreground size-11 cursor-pointer disabled:opacity-25"
            >
              <ChevronRight aria-hidden="true" className="size-4" />
            </Button>
          </div>
        </div>
        <Button
          asChild
          variant="link"
          className="text-primary min-h-11 px-0 text-xs underline underline-offset-4"
        >
          <Link href="/albums">전체 보기</Link>
        </Button>
      </div>
      <div
        ref={shelfRef}
        id="home-album-shelf"
        role="region"
        aria-label="앨범 목록"
        tabIndex={0}
        onScroll={(event) => updateEdges(event.currentTarget)}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key === "ArrowRight") scrollShelf(1);
          else if (event.key === "ArrowLeft") scrollShelf(-1);
          else if (event.key === "Home") scrollShelf(0, "start");
          else if (event.key === "End") scrollShelf(0, "end");
          else return;
          event.preventDefault();
        }}
        onDragStart={(event) => event.preventDefault()}
        onPointerDown={(event) => {
          dragged.current = false;
          if (
            event.pointerType !== "mouse" ||
            event.button !== 0 ||
            event.ctrlKey ||
            event.metaKey ||
            event.shiftKey ||
            event.altKey
          )
            return;
          gesture.current = {
            x: event.clientX,
            y: event.clientY,
            left: event.currentTarget.scrollLeft,
            id: event.pointerId,
          };
        }}
        onPointerMove={(event) => {
          const start = gesture.current;
          if (!start || start.id !== event.pointerId) return;
          const dx = event.clientX - start.x;
          if (!dragged.current) {
            if (Math.abs(dx) < 8 || Math.abs(dx) <= Math.abs(event.clientY - start.y)) return;
            dragged.current = true;
            setDragging(true);
            event.currentTarget.setPointerCapture(event.pointerId);
          }
          event.currentTarget.scrollLeft = start.left - dx;
        }}
        onPointerUp={(event) => {
          gesture.current = null;
          setDragging(false);
          if (event.currentTarget.hasPointerCapture(event.pointerId))
            event.currentTarget.releasePointerCapture(event.pointerId);
        }}
        onPointerCancel={() => {
          gesture.current = null;
          dragged.current = false;
          setDragging(false);
        }}
        onClickCapture={(event) => {
          if (!dragged.current || event.detail === 0) return;
          dragged.current = false;
          event.preventDefault();
          event.stopPropagation();
        }}
        className={`focus-visible:outline-ring -mx-5 flex scroll-px-5 gap-3 overflow-x-auto overscroll-x-contain px-5 pb-2 select-none [scrollbar-width:none] focus-visible:outline-2 focus-visible:-outline-offset-2 md:mx-0 md:scroll-px-0 md:gap-4 md:px-0 [&_h3]:min-h-10 [&::-webkit-scrollbar]:hidden ${dragging ? "cursor-grabbing snap-none" : "cursor-grab snap-x snap-proximity"}`}
      >
        {albums.map((album) => (
          <div key={album.imageSlug} className="w-[clamp(8.5rem,40vw,13rem)] shrink-0 snap-start">
            <AlbumCard album={album} />
          </div>
        ))}
      </div>
    </>
  );
}
