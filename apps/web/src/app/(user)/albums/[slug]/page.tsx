import { cache } from "react";
import { getAlbumDetailBySlug } from "@oioi-bwg/server/services/album-service";
import { ArrowLeft } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";

import { toAlbumViewModel } from "@/entities/album";

import { constructMetadata } from "@/shared/lib/metadata";
import { Button } from "@/shared/ui/button";

import { albumDisplayName } from "../../_lib/album-display-name";
import { AlbumSongListItem } from "../../_ui/album-song-list-item";

import { albumCtaStyle } from "./_lib/album-cta-style";

export const dynamic = "force-dynamic";

const getAlbumDetail = cache(getAlbumDetailBySlug);

interface AlbumPageProps {
  params: Promise<{ slug: string }>;
}

/**
 * 동적 메타데이터 생성
 */
export async function generateMetadata({ params }: AlbumPageProps) {
  const { slug } = await params;
  const album = await getAlbumDetail(slug);

  if (!album) notFound();

  return constructMetadata({
    title: `${album.name} 수록곡·응원법`,
    path: `/albums/${encodeURIComponent(album.slug)}`,
    description: `${album.name} 앨범의 수록곡 리스트와 응원법 정보를 확인하세요.`,
    image: album.imgUrl || undefined,
  });
}

/**
 * 사용자용 앨범 상세 페이지 (Server Component)
 */
export default async function AlbumDetailPage({ params }: AlbumPageProps) {
  const { slug } = await params;

  if (!slug) {
    return notFound();
  }

  const album = await getAlbumDetail(slug);

  if (!album) {
    return notFound();
  }

  const view = toAlbumViewModel(album);
  return (
    <div className="mx-auto min-h-[75vh] max-w-[1168px] px-5 py-6 md:px-9 md:py-10">
      <Link
        href={`/albums?album=${view.imageSlug}`}
        className="text-muted-foreground hover:text-foreground mb-7 inline-flex min-h-11 items-center gap-2 text-sm transition-[color,opacity] active:opacity-70 motion-reduce:transition-none"
      >
        <ArrowLeft className="size-4" />
        앨범 둘러보기
      </Link>
      <div className="grid grid-cols-1 items-start gap-8 md:grid-cols-[280px_minmax(0,1fr)] md:gap-14">
        <section className="mx-auto w-full max-w-[320px] min-w-0 md:sticky md:top-28 md:max-w-none">
          <Image
            src={view.imgUrl}
            alt={view.name}
            width={640}
            height={640}
            sizes="(max-width: 767px) 320px, 280px"
            priority
            className="aspect-square w-full rounded-xl object-cover"
          />
          <h1 className="mt-5 text-2xl leading-tight font-bold tracking-tight wrap-anywhere break-keep">
            {albumDisplayName(view.name)}
          </h1>
          <p className="text-muted-foreground mt-3 text-sm">
            QWER ·{" "}
            {view.name.match(
              /^(?:\d+(?:st|nd|rd|th) (?:Mini|Single) Album|Digital Single)/i,
            )?.[0] ?? "Album"}
          </p>
          <p className="text-muted-foreground mt-2 flex items-center gap-2 text-xs">
            <span className="h-1 w-3 rounded-full" style={{ backgroundColor: view.color }} />
            {view.releaseDate?.slice(0, 10).replaceAll("-", ". ")} · {view.songs.length}곡
          </p>
          {view.songs[0] && (
            <Button
              asChild
              className="focus-visible:ring-offset-background mt-6 h-11 w-full rounded-[var(--radius)] text-white hover:brightness-95 focus-visible:ring-white focus-visible:ring-offset-2 active:brightness-90 motion-safe:active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100"
              style={albumCtaStyle(view.color)}
            >
              <Link
                href={`/songs/${(view.songs.find((song) => song.isTitle) ?? view.songs[0]).slug}`}
              >
                응원법 보기
              </Link>
            </Button>
          )}
        </section>
        <section aria-labelledby="tracks-title" className="min-w-0">
          <div className="mb-2 flex items-center justify-between">
            <h2 id="tracks-title" className="text-xl font-semibold">
              수록곡
            </h2>
            <span className="text-muted-foreground text-xs">{view.songs.length}곡</span>
          </div>
          <ol className="bg-card divide-y rounded-xl px-3 md:px-5">
            {view.songs.map((song, index) => (
              <li key={song.slug}>
                <AlbumSongListItem song={song} idx={index} albumName={view.name} />
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
