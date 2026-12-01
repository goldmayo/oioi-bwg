"use client";

import { BadgeCheck, ChevronRight, Users } from "lucide-react";
import Link from "next/link";

import type { AlbumSong } from "@/entities/album";

import { analytics } from "@/shared/lib/analytics";
import { cn } from "@/shared/lib/utils";

import { albumDisplayName } from "../_lib/album-display-name";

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
        "hover:bg-accent flex min-h-[82px] items-center gap-5 rounded-lg px-3 py-4",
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
            <span className="bg-secondary text-muted-foreground ml-2 rounded px-1.5 py-0.5 text-[10px] font-normal">
              타이틀
            </span>
          )}
        </strong>
        <span className="text-muted-foreground mt-1 block truncate text-xs">
          {albumDisplayName(albumName)}
        </span>
      </span>
      <span className="text-muted-foreground inline-flex items-center gap-1 text-xs">
        {song.hasOfficial ? <BadgeCheck className="size-3" /> : <Users className="size-3" />}
        {song.hasOfficial ? "공식" : "팬덤"}
      </span>
      <ChevronRight className="text-muted-foreground size-4" />
    </Link>
  );
}
