"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import type { Album } from "@/entities/album";

import { analytics } from "@/shared/lib/analytics";
export function AlbumDetail({ album }: { album: Album }) {
  return (
    <article className="album-detail">
      <Link href="/" className="album-back">
        <ChevronLeft size={18} aria-hidden="true" />홈
      </Link>
      <header className="album-summary">
        <Image
          src={album.imgUrl}
          alt=""
          width={200}
          height={200}
          sizes="(max-width:767px) 112px,200px"
          priority
        />
        <div>
          {album.format && <p className="album-format">{album.format}</p>}
          <h1>{album.displayTitle ?? album.name}</h1>
          <p className="album-total">
            <i aria-hidden="true" style={{ backgroundColor: album.color }} />
            {album.songs.length}곡
          </p>
        </div>
      </header>
      <section className="album-tracks" aria-labelledby="tracks-title">
        <h2 id="tracks-title">수록곡</h2>
        <ol>
          {album.songs.map((song, index) => (
            <li key={song.slug}>
              <Link
                href={"/songs/" + song.slug}
                prefetch={false}
                onClick={() => analytics.trackSongClick(song.title, album.name)}
              >
                <span className="track-number">{String(index + 1).padStart(2, "0")}</span>
                <span className="track-name">
                  {song.title}
                  {song.isTitle && <span className="track-title">TITLE</span>}
                </span>
                <ChevronRight size={14} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ol>
      </section>
    </article>
  );
}
