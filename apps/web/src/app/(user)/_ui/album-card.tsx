"use client";
import { ChevronRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import type { Album } from "@/entities/album";

import { analytics } from "@/shared/lib/analytics";
export function AlbumCard({ album }: { album: Album }) {
  return (
    <Link
      href={"/albums/" + album.imageSlug}
      prefetch={false}
      onClick={() => analytics.trackAlbumClick(album.name, album.imageSlug)}
      className="home-album"
    >
      <Image
        src={album.imgUrl}
        alt=""
        width={200}
        height={200}
        sizes="(max-width:767px) 56px,(max-width:1050px) 28vw,170px"
      />
      <span className="home-album-copy">
        <strong title={album.name}>{album.displayTitle ?? album.name}</strong>
        <span className="home-album-meta">
          {album.format && <small>{album.format}</small>}
          <small className="home-album-count">
            <i aria-hidden="true" style={{ backgroundColor: album.color }} />
            {album.songs.length}곡
          </small>
        </span>
      </span>
      <ChevronRight className="home-album-chevron" aria-hidden="true" />
    </Link>
  );
}
