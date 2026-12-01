import { Suspense } from "react";
import { listVisibleAlbumsWithSongs } from "@oioi-bwg/server/services/album-service";
import type { Metadata } from "next";
import Link from "next/link";

import { AlbumListSkeleton, toAlbumViewModel } from "@/entities/album";

import { SITE_CONFIG } from "@/shared/config/site";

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
async function VisibleAlbumList() {
  const dbAlbums = await listVisibleAlbumsWithSongs();

  // 프론트 컴포넌트(ResponsiveAlbumList) 뷰모델 매핑
  const albumsData = dbAlbums.map(toAlbumViewModel).filter((album) => album.songs.length > 0);

  return <ResponsiveAlbumList albums={albumsData} />;
}

// ----------------------------------------------------------------------
// 2. 메인 페이지 레이아웃
// ----------------------------------------------------------------------
export default function HomePage() {
  return (
    <div className="container mx-auto min-h-screen max-w-6xl px-4 py-6 md:px-6 md:py-8">
      <header className="mb-6">
        <h1 className="text-foreground text-2xl font-bold tracking-tight md:text-3xl">
          어이어이바위게
        </h1>
        <p className="text-muted-foreground mt-2 text-sm">응원은 자유롭게, 조금 알면 더 재밌게.</p>
        <Link
          href="/chants"
          className="bg-primary text-primary-foreground focus-visible:outline-ring mt-4 inline-flex min-h-10 items-center rounded-md px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          응원법 찾아보기
        </Link>
      </header>

      <Suspense fallback={<AlbumListSkeleton />}>
        <VisibleAlbumList />
      </Suspense>
    </div>
  );
}
