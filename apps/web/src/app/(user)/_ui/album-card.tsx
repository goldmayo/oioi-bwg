import Image from "next/image";
import Link from "next/link";

import type { Album } from "@/entities/album";

import { analytics } from "@/shared/lib/analytics";

import { albumDisplayName } from "../_lib/album-display-name";

interface AlbumCardProps {
  album: Album;
}

/**
 * 앨범 그리드 아이템 컴포넌트
 * (향후 리스트 형태 등 디자인 교체 시 이 컴포넌트만 변경하면 됩니다)
 */
export function AlbumCard({ album }: AlbumCardProps) {
  return (
    <Link
      href={`/albums/${album.imageSlug}`}
      scroll={false}
      prefetch={false}
      onClick={() => analytics.trackAlbumClick(album.name, album.imageSlug)}
      className="focus-visible:outline-ring block min-w-0 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4"
    >
      <div className="relative aspect-square w-full overflow-hidden rounded-lg">
        <Image
          src={album.imgUrl}
          alt={album.name}
          fill
          sizes="(max-width: 767px) 50vw, (max-width: 1279px) 33vw, 16vw"
          className="object-cover"
        />
      </div>
      <h3 className="mt-2.5 line-clamp-2 text-sm leading-5 font-semibold break-keep">
        {albumDisplayName(album.name)}
      </h3>
      <p className="text-muted-foreground mt-1.5 flex items-center gap-1.5 text-xs">
        <span
          aria-hidden="true"
          className="h-1 w-3 rounded-full"
          style={{ backgroundColor: album.color }}
        />
        {album.releaseDate?.slice(0, 4)} · {album.songs.length}곡
      </p>
    </Link>
  );
}
