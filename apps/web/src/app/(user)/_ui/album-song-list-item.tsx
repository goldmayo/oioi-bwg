"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";

import type { AlbumSong } from "@/entities/album";
import { SongTitleBadge } from "@/entities/song";

import { analytics } from "@/shared/lib/analytics";
import { cn } from "@/shared/lib/utils";

interface AlbumSongListItemProps {
  song: AlbumSong;
  idx: number;
  albumName: string;
  className?: string;
}

/**
 * [TOBE] 앨범 내 개별 곡 아이템 컴포넌트
 * 아코디언 내부나 검색 결과 등에서 곡 단위로 표시될 때 재사용 가능합니다.
 */
export function AlbumSongListItem({ song, idx, albumName, className }: AlbumSongListItemProps) {
  return (
    <Link
      href={`/songs/${song.slug}`}
      prefetch={false}
      onClick={() => analytics.trackSongClick?.(song.title, albumName)}
      className={cn(
        "hover:bg-accent focus-visible:outline-ring flex min-h-11 items-center justify-between gap-3 px-4 py-2 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2",
        className,
      )}
    >
      <div className="flex items-center gap-4 overflow-hidden">
        {/* 트랙 번호 (바위게 컬러 연하게 적용) */}
        <span className="text-muted-foreground text-xs tabular-nums">
          {(idx + 1).toString().padStart(2, "0")}
        </span>

        <div className="flex flex-col leading-tight">
          <span className="text-foreground truncate text-sm font-medium">{song.title}</span>
        </div>
        {song.isTitle && <SongTitleBadge theme="rock" size="sm" />}
        {/* {song.hasOfficial && <OfficialBadge type="w" size="sm" />} */}
      </div>

      {/* 액션문구: 연습하기 */}
      <div className="flex items-center gap-1.5 transition-opacity group-hover:opacity-100">
        <span className="text-muted-foreground text-xs">연습하기</span>
        <ChevronRight className="text-muted-foreground size-3.5" aria-hidden="true" />
      </div>
    </Link>
  );
}
