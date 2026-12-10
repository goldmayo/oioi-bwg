import { Suspense } from "react";
import { listVisibleAlbumsWithSongs } from "@oioi-bwg/server/services/album-service";
import { ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import { toAlbumViewModel } from "@/entities/album";

import { SITE_CONFIG } from "@/shared/config/site";

import { homePhotos } from "./_config/home-photos";
import { albumDisplayName } from "./_lib/album-display-name";
import { HomePhotoCarousel } from "./_ui/home-photo-carousel";
import { ResponsiveAlbumList } from "./_ui/responsive-album-list";
import { ServiceIntroCard } from "./_ui/service-intro-card";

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

  const picks = albumsData
    .flatMap((album) => album.songs.filter((song) => song.isTitle).map((song) => ({ album, song })))
    .slice(0, 4);
  return (
    <>
      <HomePhotoCarousel photos={homePhotos} autoPlay />
      <section id="albums" className="mt-9 scroll-mt-28" aria-labelledby="albums-title">
        <ResponsiveAlbumList albums={albumsData} />
      </section>
      <div className="mt-10 grid gap-8 md:grid-cols-[1.4fr_1fr] md:gap-12">
        <section aria-labelledby="picks-title">
          <div className="mb-3 flex items-center justify-between gap-4">
            <h2 id="picks-title" className="text-xl font-semibold tracking-tight">
              함께 응원해요
            </h2>
            <Link
              href="/chants"
              className="text-muted-foreground hover:text-foreground focus-visible:outline-ring inline-flex min-h-11 items-center rounded-sm text-xs underline underline-offset-4 transition-[color,opacity] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 active:opacity-75 motion-reduce:transition-none"
            >
              모든 곡 보기
            </Link>
          </div>
          <div className="grid gap-x-7">
            {picks.map(({ album, song }) => (
              <Link
                key={song.slug}
                href={`/songs/${song.slug}`}
                className="interactive-row focus-visible:outline-ring flex min-w-0 items-center gap-3 border-b py-3 focus-visible:outline-2"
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

                <ChevronRight className="text-muted-foreground size-4" />
              </Link>
            ))}
          </div>
        </section>
        <ServiceIntroCard />
      </div>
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
        <div className="-mx-5 -mt-6 md:mx-0 md:mt-0">
          <div className="bg-muted aspect-[2/1] w-full md:aspect-auto md:min-h-[430px] md:rounded-2xl" />
        </div>
        <div className="bg-muted mt-9 mb-3 h-11 w-40 rounded-md md:mb-4 md:h-9" />
        <div className="-mx-5 flex gap-3 overflow-hidden px-5 pb-2 md:mx-0 md:gap-4 md:px-0">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="w-[clamp(8.5rem,40vw,13rem)] shrink-0">
              <div className="bg-muted aspect-square rounded-xl" />
              <div className="bg-muted mt-2.5 h-10 w-3/4 rounded-sm" />
              <div className="bg-muted mt-1.5 h-4 w-1/2 rounded-sm" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <div className="mx-auto min-h-screen w-full max-w-[1168px] px-5 py-6 md:px-9 md:py-9">
      <Suspense fallback={<HomeLoading />}>
        <HomeContent />
      </Suspense>
    </div>
  );
}
