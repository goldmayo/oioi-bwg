"use client";

import { useDeferredValue, useEffect, useRef } from "react";
import { ChevronRight, Search, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { parseAsString, useQueryState } from "nuqs";

import type { AlbumSong } from "@/entities/album";
import { SongTitleBadge } from "@/entities/song";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";

import { albumDisplayName } from "../../_lib/album-display-name";
import { GuideSourceLabel } from "../../_ui/guide-source-label";

const searchParam = parseAsString
  .withDefault("")
  .withOptions({ history: "replace", shallow: true, scroll: false });

// ----------------------------------------------------------------------
// 2. Props
// ----------------------------------------------------------------------
interface FilteredChantListProps {
  initialSongs: (AlbumSong & { albumName: string; albumCover: string })[];
}

// ----------------------------------------------------------------------
// 3. 컴포넌트
// ----------------------------------------------------------------------
export function FilteredChantList({ initialSongs }: FilteredChantListProps) {
  const [query, setQuery] = useQueryState("q", searchParam);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const focusSearch = () => {
      if (window.location.hash === "#song-search") inputRef.current?.focus({ preventScroll: true });
    };
    const focusFromShortcut = (event: KeyboardEvent) => {
      if (
        event.key !== "/" ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.isComposing ||
        event.defaultPrevented
      )
        return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.closest(
            'input, textarea, select, [role="textbox"], [role="combobox"], [role="dialog"]',
          ))
      )
        return;
      event.preventDefault();
      inputRef.current?.focus();
    };
    focusSearch();
    window.addEventListener("hashchange", focusSearch);
    window.addEventListener("keydown", focusFromShortcut);
    return () => {
      window.removeEventListener("hashchange", focusSearch);
      window.removeEventListener("keydown", focusFromShortcut);
    };
  }, []);

  const deferredQuery = useDeferredValue(query.trim().toLowerCase());
  const clearSearch = () => {
    void setQuery("");
    inputRef.current?.focus({ preventScroll: true });
  };

  // 필터링 로직
  const filteredSongs =
    deferredQuery === ""
      ? initialSongs
      : initialSongs.filter(
          (song) =>
            song.title.toLowerCase().includes(deferredQuery) ||
            song.albumName.toLowerCase().includes(deferredQuery),
        );

  return (
    <>
      {/* 검색 폼 */}
      <form role="search" className="relative mb-5" onSubmit={(event) => event.preventDefault()}>
        <label htmlFor="song-search" className="sr-only">
          곡명 또는 앨범명
        </label>
        <Search
          size={20}
          aria-hidden="true"
          className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
        />
        <Input
          ref={inputRef}
          id="song-search"
          value={query}
          onChange={(event) => void setQuery(event.target.value)}
          placeholder="곡명이나 앨범명으로 검색"
          autoComplete="off"
          aria-keyshortcuts="/"
          onKeyDown={(event) => {
            if (event.key === "Escape" && query && !event.nativeEvent.isComposing) {
              event.preventDefault();
              clearSearch();
            }
          }}
          className="bg-card border-input text-foreground placeholder:text-muted-foreground h-11 scroll-mt-28 rounded-lg py-0 pr-12 pl-10 text-base"
        />
        {query && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="검색어 지우기"
            className="active:bg-accent absolute top-0 right-0 size-11"
            onClick={clearSearch}
          >
            <X aria-hidden="true" />
          </Button>
        )}
        {!query && (
          <kbd
            aria-hidden="true"
            className="text-muted-foreground pointer-events-none absolute top-1/2 right-3 hidden -translate-y-1/2 rounded border px-1.5 text-xs md:inline-flex"
          >
            /
          </kbd>
        )}
      </form>

      {/* 결과 그리드 */}
      <p role="status" className="text-muted-foreground mb-3 text-xs">
        {filteredSongs.length}곡
      </p>
      <div className="divide-y">
        {filteredSongs.length > 0 ? (
          filteredSongs.map((song) => (
            <div key={`${song.albumName}-${song.slug}`}>
              <Link
                href={`/songs/${song.slug}`}
                prefetch={false}
                className="group hover:bg-accent active:bg-accent focus-visible:outline-ring flex min-h-20 w-full items-center justify-between gap-3 rounded-lg px-1 py-4 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 motion-reduce:transition-none md:px-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="bg-muted relative size-12 shrink-0 overflow-hidden rounded-md">
                    <Image
                      src={song.albumCover}
                      alt=""
                      fill
                      className="object-cover"
                      sizes="44px"
                    />
                  </div>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                      <h3 className="text-foreground max-w-full min-w-0 truncate text-sm font-semibold">
                        {song.title}
                      </h3>
                      {song.isTitle && (
                        <SongTitleBadge theme="subtle" size="lg" className="shrink-0" />
                      )}
                    </div>
                    <p className="text-muted-foreground line-clamp-1 text-xs">
                      {albumDisplayName(song.albumName)}
                    </p>
                  </div>
                </div>
                <div className="text-muted-foreground ml-2 flex shrink-0 items-center gap-1 text-xs">
                  <GuideSourceLabel official={song.hasOfficial} />
                  <ChevronRight className="size-3.5" aria-hidden="true" />
                </div>
              </Link>
            </div>
          ))
        ) : (
          <div className="col-span-full flex flex-col items-center justify-center px-4 py-10 text-center">
            {deferredQuery && (
              <Search size={48} aria-hidden="true" className="text-muted-foreground mb-4" />
            )}
            <p className="text-lg font-bold">
              {deferredQuery ? "검색 결과가 없어요." : "아직 공개된 곡이 없어요."}
            </p>
            {deferredQuery && (
              <>
                <p className="text-muted-foreground mt-2 max-w-full truncate text-sm">
                  “{query.trim()}”
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  className="mt-5 min-h-11"
                  onClick={clearSearch}
                >
                  전체 곡 보기
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    </>
  );
}
