"use client";

import type { Album } from "@/entities/album";

import { AlbumCard } from "./album-card";

interface ResponsiveAlbumListProps {
  albums: Album[];
}

/**
 * 사용자 홈 전용 앨범 목록 컨테이너.
 * 같은 앨범 선반을 화면 폭에 따라 2·3·6열로 표시한다.
 */
export function ResponsiveAlbumList({ albums }: ResponsiveAlbumListProps) {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-6 min-[561px]:grid-cols-3 min-[821px]:grid-cols-6">
      {albums.map((album) => (
        <AlbumCard key={`${album.name}-grid`} album={album} />
      ))}
    </div>
  );
}
