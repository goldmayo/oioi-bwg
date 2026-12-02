"use client";

import { useLayoutEffect, useRef } from "react";
import { ArrowRight, X } from "lucide-react";

import type { Album } from "@/entities/album";

import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/shared/ui/sheet";

import { AlbumCard } from "./album-card";

interface ResponsiveAlbumListProps {
  albums: Album[];
}

const SHELF_POSITION_KEY = "home-album-shelf-scroll";

/**
 * 사용자 홈 전용 앨범 목록 컨테이너.
 * 모바일은 직접 넘기는 한 줄 선반, 넓은 화면은 기존 그리드로 표시한다.
 */
export function ResponsiveAlbumList({ albums }: ResponsiveAlbumListProps) {
  const shelfRef = useRef<HTMLDivElement>(null);
  const positionRef = useRef(0);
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
    return () => {
      try {
        sessionStorage.setItem(SHELF_POSITION_KEY, String(positionRef.current));
      } catch {
        // 위치 복원은 선택적인 화면 상태다.
      }
    };
  }, []);

  return (
    <>
      <div className="mb-3 flex min-h-11 items-center justify-between gap-4 md:mb-4 md:min-h-0">
        <h2 id="albums-title" className="text-xl font-semibold tracking-tight">
          앨범에서 찾아보기
        </h2>
        <span className="text-muted-foreground hidden text-xs md:block">
          {albums.length}개 앨범
        </span>
        <Sheet>
          <SheetTrigger asChild>
            <button
              type="button"
              className="text-primary focus-visible:outline-ring inline-flex min-h-11 shrink-0 items-center gap-1 rounded-md text-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 md:hidden"
            >
              전체 보기 <ArrowRight aria-hidden="true" className="size-4" />
            </button>
          </SheetTrigger>
          <SheetContent
            side="bottom"
            showCloseButton={false}
            className="bg-card h-[88dvh] gap-0 rounded-t-2xl border-0 motion-reduce:animate-none"
          >
            <SheetHeader className="shrink-0 flex-row items-center justify-between gap-3 px-5 pt-4 pb-3">
              <div className="space-y-1">
                <SheetTitle className="text-xl">전체 앨범</SheetTitle>
                <SheetDescription>{albums.length}개 앨범</SheetDescription>
              </div>
              <SheetClose asChild>
                <button
                  type="button"
                  aria-label="앨범 전체 보기 닫기"
                  className="hover:bg-accent focus-visible:outline-ring flex size-11 items-center justify-center rounded-full focus-visible:outline-2"
                >
                  <X aria-hidden="true" className="size-5" />
                </button>
              </SheetClose>
            </SheetHeader>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-2 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
              <div className="grid grid-cols-2 gap-x-4 gap-y-6 [&_h3]:min-h-10">
                {albums.map((album) => (
                  <AlbumCard key={album.imageSlug} album={album} />
                ))}
              </div>
            </div>
          </SheetContent>
        </Sheet>
      </div>
      <div
        ref={shelfRef}
        role="region"
        aria-label="앨범 목록"
        tabIndex={0}
        onScroll={(event) => {
          positionRef.current = event.currentTarget.scrollLeft;
        }}
        className="focus-visible:outline-ring -mx-5 flex snap-x snap-proximity scroll-px-5 gap-3 overflow-x-auto overscroll-x-contain px-5 pb-2 [scrollbar-width:none] focus-visible:outline-2 focus-visible:-outline-offset-2 min-[768px]:grid-cols-3 min-[821px]:grid-cols-6 md:mx-0 md:grid md:gap-x-4 md:gap-y-6 md:overflow-visible md:px-0 md:pb-0 [&_h3]:min-h-10 md:[&_h3]:min-h-0 [&::-webkit-scrollbar]:hidden"
      >
        {albums.map((album) => (
          <div
            key={album.imageSlug}
            className="w-[40vw] max-w-44 shrink-0 snap-start md:w-auto md:max-w-none"
          >
            <AlbumCard album={album} />
          </div>
        ))}
      </div>
    </>
  );
}
