import { Suspense } from "react";
import { listVisibleAlbumsWithSongs } from "@oioi-bwg/server/services/album-service";
import { ArrowRight, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import { toAlbumViewModel } from "@/entities/album";

import { SITE_CONFIG } from "@/shared/config/site";

import { homePhotoPreview } from "./_config/home-photo-preview";
import { albumDisplayName } from "./_lib/album-display-name";
import { HomePhotoCarousel } from "./_ui/home-photo-carousel";
import { ResponsiveAlbumList } from "./_ui/responsive-album-list";

const HOME_TITLE = "QWER 응원법 가이드";
const HOME_DESCRIPTION = "QWER 노래별 응원법과 싱크 가사를 앨범별로 확인하고 함께 연습해 보세요.";

export const metadata: Metadata = {
  title: HOME_TITLE,
  description: HOME_DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "ko_KR",
    url: "/",
    title: `${HOME_TITLE} | ${SITE_CONFIG.name}`,
    description: HOME_DESCRIPTION,
    siteName: SITE_CONFIG.name,
    images: [
      {
        url: SITE_CONFIG.ogImage,
        width: 1200,
        height: 630,
        alt: `${SITE_CONFIG.name} QWER 응원법 가이드`,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `${HOME_TITLE} | ${SITE_CONFIG.name}`,
    description: HOME_DESCRIPTION,
    images: [SITE_CONFIG.ogImage],
  },
};

export const dynamic = "force-dynamic";

// ----------------------------------------------------------------------
// 1. 데이터 페칭 컴포넌트 (Async 래퍼)
// ----------------------------------------------------------------------
async function HomeContent() {
  const dbAlbums = await listVisibleAlbumsWithSongs();

  // 프론트 컴포넌트(ResponsiveAlbumList) 뷰모델 매핑
  const albumsData = dbAlbums.map(toAlbumViewModel).filter((album) => album.songs.length > 0);

  const featured = albumsData[0];
  const picks = albumsData
    .flatMap((album) => album.songs.filter((song) => song.isTitle).map((song) => ({ album, song })))
    .slice(0, 4);
  return (
    <>
      <section
        className="grid items-center gap-6 md:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] md:gap-9"
        aria-labelledby="home-title"
      >
        <div>
          <h1
            id="home-title"
            className="text-3xl leading-snug font-bold tracking-[-0.035em] text-balance md:text-[42px]"
          >
            응원은 자유롭게.
            <br />
            조금 알면 더 재밌게.
          </h1>
          <p className="text-muted-foreground mt-4 text-sm leading-7">
            QWER의 곡을 찾고,
            <br />
            함께 외칠 부분을 미리 만나보세요.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <Link
              href="/chants"
              className="bg-primary text-primary-foreground focus-visible:outline-ring inline-flex min-h-10 items-center gap-2 rounded-md px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              응원법 찾아보기
              <ArrowRight className="size-4" />
            </Link>
            <a
              href="#albums"
              className="bg-secondary text-secondary-foreground focus-visible:outline-ring inline-flex min-h-10 items-center rounded-md px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              앨범 둘러보기
            </a>
          </div>
        </div>
        {process.env.NEXT_PUBLIC_APP_ENV === "local" ? (
          <HomePhotoCarousel photos={homePhotoPreview} />
        ) : featured ? (
          <figure>
            <Link href={`/albums/${featured.imageSlug}`}>
              <Image
                src={featured.imgUrl}
                alt={featured.name}
                width={600}
                height={400}
                sizes="(max-width: 767px) 100vw, 55vw"
                loading="eager"
                className="aspect-[16/10] w-full rounded-xl object-cover"
              />
            </Link>
            <figcaption className="text-muted-foreground pt-3 text-xs">
              {albumDisplayName(featured.name)}
            </figcaption>
          </figure>
        ) : null}
      </section>
      <section id="albums" className="mt-9 scroll-mt-28" aria-labelledby="albums-title">
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 id="albums-title" className="text-xl font-semibold tracking-tight">
            앨범에서 찾아보기
          </h2>
          <span className="text-muted-foreground text-xs">{albumsData.length}개 앨범</span>
        </div>
        <ResponsiveAlbumList albums={albumsData} />
      </section>
      <section className="mt-9" aria-labelledby="picks-title">
        <div className="mb-3 flex items-center justify-between gap-4">
          <h2 id="picks-title" className="text-xl font-semibold tracking-tight">
            함께 외쳐볼까요?
          </h2>
          <Link
            href="/chants"
            className="text-muted-foreground inline-flex min-h-10 items-center gap-2 text-xs hover:underline"
          >
            모든 곡 보기
            <ArrowRight className="size-4" />
          </Link>
        </div>
        <div className="grid gap-x-7 md:grid-cols-2">
          {picks.map(({ album, song }) => (
            <Link
              key={song.slug}
              href={`/songs/${song.slug}`}
              className="hover:bg-accent focus-visible:outline-ring flex min-w-0 items-center gap-3 border-b py-3 focus-visible:outline-2"
            >
              <Image
                src={album.imgUrl}
                alt=""
                width={46}
                height={46}
                className="size-12 rounded-md object-cover"
              />
              <span className="min-w-0 flex-1">
                <strong className="block truncate text-sm font-semibold">{song.title}</strong>
                <span className="text-muted-foreground mt-1 block truncate text-xs">
                  {albumDisplayName(album.name)}
                </span>
              </span>
              <span className="text-muted-foreground text-xs">연습하기</span>
              <ChevronRight className="text-muted-foreground size-4" />
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}

// ----------------------------------------------------------------------
// 2. 메인 페이지 레이아웃
// ----------------------------------------------------------------------
function HomeLoading() {
  return (
    <div role="status" aria-label="앨범을 불러오는 중" className="motion-safe:animate-pulse">
      <div aria-hidden="true">
        <div className="grid items-center gap-6 md:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] md:gap-9">
          <div className="space-y-5 py-3">
            <div className="bg-muted h-24 w-full max-w-80 rounded-md" />
            <div className="bg-muted h-14 w-56 rounded-md" />
            <div className="bg-muted h-10 w-60 rounded-md" />
          </div>
          <div>
            <div className="bg-muted aspect-[390/210] rounded-xl md:aspect-[16/10]" />
            <div className="bg-muted mt-2 h-9 w-28 rounded-md" />
          </div>
        </div>
        <div className="bg-muted mt-9 mb-4 h-7 w-40 rounded-md" />
        <div className="grid grid-cols-2 gap-4 min-[561px]:grid-cols-3 min-[821px]:grid-cols-6">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index}>
              <div className="bg-muted aspect-square rounded-xl" />
              <div className="bg-muted mt-3 h-5 w-3/4 rounded-sm" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <div className="mx-auto min-h-screen w-full max-w-7xl px-5 py-6 md:px-9 md:py-9">
      <Suspense fallback={<HomeLoading />}>
        <HomeContent />
      </Suspense>
    </div>
  );
}
