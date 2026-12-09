"use client";

import { useDeferredValue, useEffect, useRef } from "react";
import { ChevronRight, Search, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { parseAsBoolean, parseAsString, useQueryStates } from "nuqs";

import { SongTitleBadge } from "@/entities/song";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";

import { albumDisplayName } from "../../_lib/album-display-name";
import { GuideSourceLabel } from "../../_ui/guide-source-label";
import {
  type ChantAlbum,
  type ChantFilter,
  type ChantSong,
  filterChants,
} from "../_lib/chant-filter";

import { ChantFilters } from "./chant-filters";

const searchParams = {
  q: parseAsString.withDefault(""),
  album: parseAsString.withDefault(""),
  title: parseAsBoolean.withDefault(false),
};

// ----------------------------------------------------------------------
// 2. Props
// ----------------------------------------------------------------------
interface FilteredChantListProps {
  initialSongs: ChantSong[];
  albums: ChantAlbum[];
}

// ----------------------------------------------------------------------
// 3. 컴포넌트
// ----------------------------------------------------------------------
export function FilteredChantList({ initialSongs, albums }: FilteredChantListProps) {
  const [params, setParams] = useQueryStates(searchParams, {
    history: "replace",
    shallow: true,
    scroll: false,
  });
  const query = params.q;
  const filter = { album: params.album, title: params.title };
  const setQuery = (q: string) => setParams({ q });
  const applyFilter = (next: ChantFilter) => {
    void setParams(next, { history: "push" });
  };
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const focusSearch = () => {
      if (window.location.hash === "#song-search") inputRef.current?.focus({ preventScroll: true });
    };
    focusSearch();
    window.addEventListener("hashchange", focusSearch);
    return () => {
      window.removeEventListener("hashchange", focusSearch);
    };
  }, []);

  const deferredQuery = useDeferredValue(query.trim().toLowerCase());
  const clearSearch = () => {
    void setQuery("");
    inputRef.current?.focus({ preventScroll: true });
  };

  const filteredSongs = filterChants(initialSongs, deferredQuery, filter);
  const selectedAlbum = albums.find((album) => album.slug === filter.album);
  const hasConditions = !!(query || filter.album || filter.title);
  const clearConditions = () => {
    void setParams({ q: "", album: "", title: false }, { history: "push" });
    inputRef.current?.focus({ preventScroll: true });
  };

  return (
    <section aria-label="곡 검색과 필터" className="flex flex-1 flex-col">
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
      </form>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <ChantFilters
          albums={albums}
          songs={initialSongs}
          query={query}
          value={filter}
          onChange={applyFilter}
        />
        {(filter.album || filter.title) && (
          <div className="flex min-w-0 flex-1 flex-wrap gap-2 md:hidden" aria-label="적용한 필터">
            {filter.album && (
              <Button
                type="button"
                variant="secondary"
                className="bg-selected text-primary h-11 max-w-40 justify-between gap-2 px-3"
                aria-label="앨범 필터 해제"
                onClick={() => applyFilter({ ...filter, album: "" })}
              >
                <span className="truncate text-left text-xs">
                  {selectedAlbum ? albumDisplayName(selectedAlbum.name) : "앨범을 찾을 수 없어요"}
                </span>
                <X aria-hidden="true" />
              </Button>
            )}
            {filter.title && (
              <Button
                type="button"
                variant="secondary"
                className="bg-selected text-primary min-h-11 px-3 text-xs"
                aria-label="타이틀곡 필터 해제"
                onClick={() => applyFilter({ ...filter, title: false })}
              >
                타이틀곡만
                <X aria-hidden="true" />
              </Button>
            )}
          </div>
        )}

        {/* 결과 그리드 */}
        <p role="status" className="text-muted-foreground ml-auto shrink-0 text-xs">
          {filteredSongs.length}곡
        </p>
      </div>
      <div className="flex flex-1 flex-col">
        {filteredSongs.length > 0 ? (
          <div className="divide-y">
            {filteredSongs.map((song) => (
              <div key={`${song.albumName}-${song.slug}`}>
                <Link
                  href={`/songs/${song.slug}`}
                  prefetch={false}
                  className="interactive-row group focus-visible:outline-ring flex min-h-20 w-full items-center justify-between gap-3 rounded-lg px-1 py-4 focus-visible:outline-2 focus-visible:outline-offset-2 md:px-3"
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
                    <ChevronRight
                      className="group-hover:text-foreground size-3.5 transition-[color,translate] motion-safe:group-hover:translate-x-0.5 motion-reduce:transition-none"
                      aria-hidden="true"
                    />
                  </div>
                </Link>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex min-h-64 flex-1 flex-col items-center justify-center px-4 py-10 text-center">
            {hasConditions && (
              <Search size={48} aria-hidden="true" className="text-muted-foreground mb-4" />
            )}
            <p className="text-lg font-bold">
              {hasConditions ? "검색 결과가 없어요." : "아직 공개된 곡이 없어요."}
            </p>
            {hasConditions && (
              <>
                {query && (
                  <p className="text-muted-foreground mt-2 max-w-full truncate text-sm">
                    “{query.trim()}”
                  </p>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  className="mt-5 min-h-11"
                  onClick={clearConditions}
                >
                  전체 곡 보기
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
