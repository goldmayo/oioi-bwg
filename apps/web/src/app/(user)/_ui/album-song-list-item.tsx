"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";

import type { AlbumSong } from "@/entities/album";
import { SongTitleBadge } from "@/entities/song";

import { analytics } from "@/shared/lib/analytics";
import { cn } from "@/shared/lib/utils";

import { albumDisplayName } from "../_lib/album-display-name";

import { GuideSourceLabel } from "./guide-source-label";

interface AlbumSongListItemProps {
  song: AlbumSong;
  idx: number;
  albumName: string;
  className?: string;
}

export function AlbumSongListItem({ song, idx, albumName, className }: AlbumSongListItemProps) {
  return (
    <Link
      href={`/songs/${song.slug}`}
      prefetch={false}
      onClick={() => analytics.trackSongClick(song.title, albumName)}
      className={cn(
        "hover:bg-accent active:bg-accent focus-visible:outline-ring flex min-h-[82px] items-center gap-4 rounded-lg px-2 py-4 focus-visible:outline-2 focus-visible:outline-offset-2 md:gap-5",
        className,
      )}
    >
      <span className="text-muted-foreground w-6 text-sm tabular-nums">
        {String(idx + 1).padStart(2, "0")}
      </span>
      <span className="min-w-0 flex-1">
        <strong className="block text-sm font-semibold">
          {song.title}
          {song.isTitle && (
            <SongTitleBadge theme="subtle" size="lg" className="ml-2 align-middle" />
          )}
        </strong>
        <span className="text-muted-foreground mt-1 block truncate text-xs">
          {albumDisplayName(albumName)}
        </span>
      </span>
      <GuideSourceLabel official={song.hasOfficial} />
      <ChevronRight aria-hidden="true" className="text-muted-foreground size-4 shrink-0" />
    </Link>
  );
}
