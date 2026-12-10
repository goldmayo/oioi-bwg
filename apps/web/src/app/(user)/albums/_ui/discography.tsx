"use client";

import { type CSSProperties, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, LayoutGrid, List } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { parseAsString, parseAsStringLiteral, useQueryStates } from "nuqs";

import type { Album } from "@/entities/album";

import { Button } from "@/shared/ui/button";

import { albumDisplayName } from "../../_lib/album-display-name";

import styles from "./discography.module.css";

const parsers = {
  year: parseAsString.withDefault(""),
  view: parseAsStringLiteral(["gallery", "list"]).withDefault("gallery"),
  album: parseAsString.withDefault(""),
};
const albumType = (album: Album) =>
  album.name.match(/^(?:\d+(?:st|nd|rd|th) (?:Mini|Single) Album|Digital Single)/i)?.[0] ?? "Album";

export function Discography({ albums }: { albums: Album[] }) {
  const [params, setParams] = useQueryStates(parsers, {
    shallow: true,
    scroll: false,
    history: "replace",
  });
  const years = [
    ...new Set(
      albums.flatMap((album) => (album.releaseDate ? [album.releaseDate.slice(0, 4)] : [])),
    ),
  ];
  const visible = albums.filter(
    (album) => !params.year || album.releaseDate?.startsWith(params.year),
  );
  const selectedIndex = Math.max(
    0,
    visible.findIndex((album) => album.imageSlug === params.album),
  );
  const selected = visible[selectedIndex];
  const select = (index: number) => {
    const album = visible[(index + visible.length) % visible.length];
    if (album) void setParams({ album: album.imageSlug });
  };
  const chooseYear = (year: string) => {
    void setParams({ year, album: "" }, { history: "push" });
  };

  return (
    <div className="mx-auto min-h-[calc(100svh-125px)] w-full max-w-[1168px] px-5 pt-6 pb-10 md:px-9 md:pt-9">
      <header className="mb-1 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">디스코그래피</h1>
        <div
          className="bg-card inline-flex rounded-lg border p-0.5"
          role="group"
          aria-label="앨범 보기 방식"
        >
          {(
            [
              { view: "gallery", label: "입체 보기", Icon: LayoutGrid },
              { view: "list", label: "목록 보기", Icon: List },
            ] as const
          ).map(({ view, label, Icon }) => (
            <Button
              key={view}
              type="button"
              size="icon"
              variant="ghost"
              aria-label={label}
              aria-pressed={params.view === view}
              onClick={() => void setParams({ view }, { history: "push" })}
              className="aria-pressed:bg-selected aria-pressed:text-primary size-10"
            >
              <Icon aria-hidden="true" className="size-5" />
            </Button>
          ))}
        </div>
      </header>
      <div className="mb-5 flex gap-1 overflow-x-auto border-b" role="group" aria-label="발매 연도">
        {["", ...years].map((year) => (
          <Button
            key={year}
            type="button"
            variant="ghost"
            aria-pressed={params.year === year}
            onClick={() => chooseYear(year)}
            className="text-muted-foreground aria-pressed:border-primary aria-pressed:text-foreground h-11 shrink-0 rounded-none border-b-2 border-transparent px-4"
          >
            {year || "전체"}
          </Button>
        ))}
      </div>
      {selected && params.view === "gallery" && (
        <>
          <AlbumCoverStage albums={visible} selectedIndex={selectedIndex} select={select} />
          <AlbumDetails albums={visible} selectedIndex={selectedIndex} select={select} />
          <p className="text-muted-foreground mt-6 text-center text-sm" role="status">
            {selectedIndex + 1} / {visible.length}
          </p>
        </>
      )}
      {selected && params.view === "list" && (
        <div className="divide-y">
          {visible.map((album) => (
            <Link
              key={album.imageSlug}
              href={`/albums/${album.imageSlug}`}
              className="interactive-row flex min-h-24 items-center gap-4 rounded-lg px-3 py-4"
            >
              <Image
                src={album.imgUrl}
                alt=""
                width={64}
                height={64}
                className="size-16 rounded-md object-cover"
              />
              <span className="min-w-0 flex-1">
                <strong className="block text-base">{albumDisplayName(album.name)}</strong>
                <span className="text-muted-foreground mt-1 block text-sm">
                  {album.releaseDate?.slice(0, 4)} · {album.songs.length}곡
                </span>
              </span>
              <ChevronRight aria-hidden="true" className="text-muted-foreground size-5" />
            </Link>
          ))}
        </div>
      )}
      {!selected && (
        <p className="text-muted-foreground py-24 text-center">이 연도에 공개된 앨범이 없어요.</p>
      )}
    </div>
  );
}

function AlbumDetails({
  albums,
  selectedIndex,
  select,
}: {
  albums: Album[];
  selectedIndex: number;
  select: (index: number) => void;
}) {
  const selected = albums[selectedIndex];

  return (
    <div className="mx-auto mt-2 max-w-xl text-center">
      <div className="grid grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11"
          aria-label="이전 앨범"
          disabled={albums.length < 2}
          onClick={() => select(selectedIndex - 1)}
        >
          <ChevronLeft aria-hidden="true" className="size-6" />
        </Button>
        <div className={styles.details} aria-live="polite" aria-atomic="true">
          {albums.map((album, index) => (
            <div
              key={album.imageSlug}
              className={styles.detail}
              aria-hidden={index !== selectedIndex}
            >
              <h2 className="text-[28px] leading-tight font-bold tracking-tight text-balance break-keep md:text-3xl">
                {albumDisplayName(album.name)}
              </h2>
              <p className="text-muted-foreground mt-2 text-sm">
                {albumType(album)} · {album.releaseDate?.slice(0, 4)} · {album.songs.length}곡
              </p>
            </div>
          ))}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11"
          aria-label="다음 앨범"
          disabled={albums.length < 2}
          onClick={() => select(selectedIndex + 1)}
        >
          <ChevronRight aria-hidden="true" className="size-6" />
        </Button>
      </div>
      <Button
        asChild
        className="mt-6 h-12 w-full text-base font-semibold text-white hover:brightness-95 active:brightness-90"
        style={{ backgroundColor: selected.color }}
      >
        <Link href={`/albums/${selected.imageSlug}`}>응원법 보기</Link>
      </Button>
    </div>
  );
}

function AlbumCoverStage({
  albums: visible,
  selectedIndex,
  select,
}: {
  albums: Album[];
  selectedIndex: number;
  select: (index: number) => void;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [dragX, setDragX] = useState(0);
  const gesture = useRef<{ x: number; y: number; id: number } | null>(null);
  const dragged = useRef(false);

  return (
    <div
      className={styles.stage}
      ref={stageRef}
      style={{ "--drag": `${dragX}px` } as CSSProperties}
      data-dragging={dragX !== 0}
      role="region"
      aria-label="입체 앨범 갤러리"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "ArrowLeft") select(selectedIndex - 1);
        else if (event.key === "ArrowRight") select(selectedIndex + 1);
        else if (event.key === "Home") select(0);
        else if (event.key === "End") select(visible.length - 1);
        else return;
        event.preventDefault();
      }}
      onDragStart={(event) => event.preventDefault()}
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) return;
        dragged.current = false;
        gesture.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
      }}
      onPointerMove={(event) => {
        const start = gesture.current;
        if (start?.id !== event.pointerId) return;
        if (
          Math.abs(event.clientX - start.x) > 10 &&
          Math.abs(event.clientX - start.x) > Math.abs(event.clientY - start.y) * 1.5
        ) {
          dragged.current = true;
          setDragX(Math.max(-160, Math.min(160, event.clientX - start.x)));
          event.currentTarget.setPointerCapture(event.pointerId);
        }
      }}
      onPointerUp={(event) => {
        const start = gesture.current;
        gesture.current = null;
        setDragX(0);
        if (!start || start.id !== event.pointerId) return;
        const dx = event.clientX - start.x;
        if (Math.abs(dx) > 35 && Math.abs(dx) > Math.abs(event.clientY - start.y) * 1.5)
          select(selectedIndex + (dx < 0 ? 1 : -1));
        if (event.currentTarget.hasPointerCapture(event.pointerId))
          event.currentTarget.releasePointerCapture(event.pointerId);
      }}
      onPointerCancel={() => {
        gesture.current = null;
        dragged.current = false;
        setDragX(0);
      }}
      onLostPointerCapture={() => {
        gesture.current = null;
        setDragX(0);
      }}
      onClickCapture={(event) => {
        if (dragged.current) {
          event.preventDefault();
          event.stopPropagation();
          dragged.current = false;
        }
      }}
    >
      {visible.map((album, index) => {
        let delta = (index - selectedIndex + visible.length) % visible.length;
        if (delta > visible.length / 2) delta -= visible.length;
        const active = delta === 0;
        const shown = Math.abs(delta) <= 1;
        const style = {
          "--position": delta,
          "--scale": active ? 1 : 0.84,
          zIndex: active ? 3 : 2,
          opacity: shown ? 1 : 0,
          pointerEvents: shown ? "auto" : "none",
        } as CSSProperties;
        const cover = (
          <Image
            src={album.imgUrl}
            alt={albumDisplayName(album.name)}
            width={640}
            height={640}
            sizes="(max-width:767px) 54vw,420px"
            priority={index < 3}
            draggable={false}
          />
        );
        return (
          <Link
            key={album.imageSlug}
            href={`/albums/${album.imageSlug}`}
            prefetch={false}
            aria-label={
              active ? albumDisplayName(album.name) : `${albumDisplayName(album.name)} 선택`
            }
            aria-hidden={!shown}
            aria-current={active ? "true" : undefined}
            tabIndex={shown ? 0 : -1}
            className={styles.cover}
            style={style}
            onClick={(event) => {
              if (active) return;
              event.preventDefault();
              select(index);
              requestAnimationFrame(() => stageRef.current?.focus({ preventScroll: true }));
            }}
          >
            {cover}
          </Link>
        );
      })}
    </div>
  );
}
