"use client";

import { useId, useRef, useState } from "react";
import { Check, Disc3, Search, X } from "lucide-react";
import Image from "next/image";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";

import { albumDisplayName } from "../../_lib/album-display-name";
import type { ChantAlbum } from "../_lib/chant-filter";

export function AlbumPicker({
  albums,
  value,
  onSelect,
}: {
  albums: ChantAlbum[];
  value: string;
  onSelect: (slug: string) => void;
}) {
  const [query, setQuery] = useState("");
  const searchId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const clearSearch = () => {
    setQuery("");
    inputRef.current?.focus({ preventScroll: true });
  };
  const filtered = albums.filter((album) =>
    album.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="relative mx-5 mb-3 shrink-0">
        <label htmlFor={searchId} className="sr-only">
          앨범명으로 검색
        </label>
        <Search
          aria-hidden="true"
          className="text-muted-foreground pointer-events-none absolute top-3 left-3 size-5"
        />
        <Input
          ref={inputRef}
          id={searchId}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="앨범명으로 검색"
          autoComplete="off"
          className="bg-muted h-11 pr-11 pl-10 text-base"
        />
        {query && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="앨범 검색어 지우기"
            className="absolute top-0 right-0 size-11"
            onClick={clearSearch}
          >
            <X aria-hidden="true" />
          </Button>
        )}
      </div>
      <div
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3"
        aria-label="앨범 목록"
        onFocusCapture={(event) => event.target.scrollIntoView?.({ block: "nearest" })}
      >
        <Button
          type="button"
          variant="ghost"
          aria-pressed={!value}
          onClick={() => onSelect("")}
          className="interactive-row mb-1 h-auto min-h-14 w-full justify-start gap-3 px-3 text-left"
        >
          <Disc3 aria-hidden="true" className="text-muted-foreground size-10 p-2" />
          <span className="flex-1">전체 앨범</span>
          {!value && <Check aria-hidden="true" className="size-5" />}
        </Button>
        <p role="status" className="text-muted-foreground px-3 pt-2 pb-1 text-xs">
          {filtered.length}개 앨범
        </p>
        {filtered.map((album) => (
          <Button
            key={album.slug}
            type="button"
            variant="ghost"
            aria-label={albumDisplayName(album.name)}
            aria-pressed={value === album.slug}
            onClick={() => onSelect(album.slug)}
            className="interactive-row [&[aria-pressed=true]>svg]:text-primary h-auto min-h-[72px] w-full justify-start gap-3 px-3 py-3 text-left whitespace-normal"
          >
            <Image
              src={album.cover}
              alt=""
              width={44}
              height={44}
              className="bg-muted size-11 shrink-0 rounded-md object-cover"
            />
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 text-sm font-semibold">
                {albumDisplayName(album.name)}
              </span>
              <span className="text-muted-foreground mt-1 block text-xs">
                {album.releaseDate && `${album.releaseDate.slice(0, 4)} · `}
                {album.songCount}곡
              </span>
            </span>
            {value === album.slug && <Check aria-hidden="true" className="size-5 shrink-0" />}
          </Button>
        ))}
        {filtered.length === 0 && (
          <p className="text-muted-foreground py-10 text-center text-sm">검색한 앨범이 없어요.</p>
        )}
      </div>
    </div>
  );
}
