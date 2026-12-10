import Image from "next/image";
import Link from "next/link";

import type { Album } from "@/entities/album";

import { analytics } from "@/shared/lib/analytics";

import { albumDisplayName } from "../_lib/album-display-name";

interface AlbumCardProps {
  album: Album;
}

/** 홈 앨범 선반과 전체 보기에서 사용하는 앨범 링크. */
export function AlbumCard({ album }: AlbumCardProps) {
  return (
    <Link
      href={`/albums/${album.imageSlug}`}
      scroll={false}
      prefetch={false}
      onClick={() => analytics.trackAlbumClick(album.name, album.imageSlug)}
      className="group focus-visible:outline-ring block min-w-0 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 active:[&_img]:opacity-80"
    >
      <div className="relative aspect-square w-full overflow-hidden rounded-lg">
        <Image
          src={album.imgUrl}
          alt={album.name}
          fill
          sizes="(max-width: 767px) 50vw, 208px"
          className="object-cover transition-transform duration-300 group-hover:scale-[1.025] motion-reduce:transform-none motion-reduce:transition-none"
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
