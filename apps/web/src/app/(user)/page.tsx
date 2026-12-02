import { Suspense } from "react";
import { listVisibleAlbumsWithSongs } from "@oioi-bwg/server/services/album-service";
import { ArrowRight, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import { toAlbumViewModel } from "@/entities/album";

import { SITE_CONFIG } from "@/shared/config/site";

import { homePhotos } from "./_config/home-photos";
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

  const picks = albumsData
    .flatMap((album) => album.songs.filter((song) => song.isTitle).map((song) => ({ album, song })))
    .slice(0, 4);
  return (
    <>
      <HomePhotoCarousel photos={homePhotos} autoPlay />
      <section id="albums" className="mt-9 scroll-mt-28" aria-labelledby="albums-title">
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 id="albums-title" className="text-xl font-semibold tracking-tight">
            앨범에서 찾아보기
          </h2>
          <span className="text-muted-foreground text-xs">{albumsData.length}개 앨범</span>
        </div>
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
              className="text-muted-foreground inline-flex min-h-10 items-center gap-2 text-xs hover:underline"
            >
              모든 곡 보기
              <ArrowRight className="size-4" />
            </Link>
          </div>
          <div className="grid gap-x-7">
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

                <ChevronRight className="text-muted-foreground size-4" />
              </Link>
            ))}
          </div>
        </section>
        <aside
          aria-label="서비스 소개"
          className="bg-intro-surface text-intro-foreground rounded-xl p-6 md:p-7"
        >
          <h2 className="text-xl leading-snug font-semibold tracking-tight">
            좋아하는 마음을,
            <br />
            각자의 목소리로.
          </h2>
          <p className="text-intro-muted mt-4 max-w-72 text-sm leading-6">
            함께 외칠 순간을 찾아보고, 응원은 편한 방식으로 즐겨요.
          </p>
          <Link
            href="/chants"
            className="text-intro-link mt-4 inline-flex min-h-10 items-center gap-2 text-sm font-medium"
          >
            응원법 살펴보기 <ArrowRight className="size-4" />
          </Link>
          <div aria-label="QWER 멤버 색상" className="mt-6 flex gap-2">
            <span className="bg-qwer-q size-6 rounded-full border border-gray-400" />
            <span className="bg-qwer-w size-6 rounded-full" />
            <span className="bg-qwer-e size-6 rounded-full" />
            <span className="bg-qwer-r size-6 rounded-full" />
          </div>
        </aside>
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
        <div className="bg-muted min-h-[370px] rounded-2xl md:min-h-[430px]" />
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
    <div className="mx-auto min-h-screen w-full max-w-[1168px] px-5 py-6 md:px-9 md:py-9">
      <Suspense fallback={<HomeLoading />}>
        <HomeContent />
      </Suspense>
    </div>
  );
}
