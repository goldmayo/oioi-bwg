"use client";

import { useDeferredValue, useEffect } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronRight, Search } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { z } from "zod";

import type { AlbumSong } from "@/entities/album";
import { SongTitleBadge } from "@/entities/song";

import { Form, FormControl, FormField, FormItem, FormLabel } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";

import { albumDisplayName } from "../../_lib/album-display-name";
import { GuideSourceLabel } from "../../_ui/guide-source-label";

// ----------------------------------------------------------------------
// 1. 검색 스키마
// ----------------------------------------------------------------------
const searchSchema = z.object({
  query: z.string(),
});

type SearchFormValues = z.infer<typeof searchSchema>;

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
  const form = useForm<SearchFormValues>({
    resolver: zodResolver(searchSchema),
    defaultValues: { query: "" },
  });

  const { setFocus } = form;
  useEffect(() => {
    const focusSearch = () => {
      if (window.location.hash === "#song-search") setFocus("query");
    };
    focusSearch();
    window.addEventListener("hashchange", focusSearch);
    return () => window.removeEventListener("hashchange", focusSearch);
  }, [setFocus]);

  const queryValue = useWatch({ control: form.control, name: "query" });
  const deferredQuery = useDeferredValue(queryValue);

  // 필터링 로직
  const filteredSongs =
    deferredQuery.trim() === ""
      ? initialSongs
      : initialSongs.filter(
          (song) =>
            song.title.toLowerCase().includes(deferredQuery.toLowerCase()) ||
            song.albumName.toLowerCase().includes(deferredQuery.toLowerCase()),
        );

  return (
    <>
      {/* 검색 폼 */}
      <Form {...form}>
        <form className="relative mb-5" onSubmit={(e) => e.preventDefault()}>
          <FormField
            control={form.control}
            name="query"
            render={({ field }) => (
              <FormItem className="relative">
                <FormLabel htmlFor="song-search" className="sr-only">
                  곡명 또는 앨범명
                </FormLabel>
                <Search
                  size={20}
                  aria-hidden="true"
                  className="text-muted-foreground absolute top-1/2 left-3 -translate-y-1/2"
                />
                <FormControl>
                  <Input
                    {...field}
                    id="song-search"
                    placeholder="곡명이나 앨범명으로 검색"
                    autoComplete="off"
                    className="bg-card border-input text-foreground placeholder:text-muted-foreground h-11 scroll-mt-28 rounded-lg py-0 pr-3 pl-10 text-base"
                  />
                </FormControl>
              </FormItem>
            )}
          />
        </form>
      </Form>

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
                className="group hover:bg-accent focus-visible:outline-ring flex min-h-20 w-full items-center justify-between gap-3 rounded-lg px-1 py-4 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 md:px-3"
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
                    <h3 className="text-foreground line-clamp-1 text-sm font-semibold">
                      {song.title}{" "}
                      {song.isTitle && (
                        <SongTitleBadge theme="subtle" size="lg" className="ml-1 align-middle" />
                      )}
                    </h3>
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
            <Search size={48} className="text-muted-foreground mb-4" />
            <p className="text-lg font-bold">검색 결과가 없습니다.</p>
          </div>
        )}
      </div>
    </>
  );
}
