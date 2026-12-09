import { Suspense } from "react";
import { listVisibleAlbumsWithSongs } from "@oioi-bwg/server/services/album-service";
import { NuqsAdapter } from "nuqs/adapters/next/app";

import { AlbumListSkeleton } from "@/entities/album";

import { constructMetadata } from "@/shared/lib/metadata";

import { FilteredChantList } from "./_ui/filtered-chant-list";

export const dynamic = "force-dynamic";

/**
 * [RENEWAL] 서버 사이드 데이터 페칭 및 렌더링
 */
async function ChantsDataWrapper() {
  const dbAlbums = await listVisibleAlbumsWithSongs();

  // 인터페이스 매핑 및 평탄화
  const allSongs = dbAlbums.flatMap((album) =>
    album.songs.map((s) => ({
      title: s.title,
      slug: s.slug,
      hasOfficial: s.hasOfficialCheer,
      albumSlug: album.slug,
      albumName: album.name,
      albumCover: album.imgUrl,
      youtubeId: s.youtubeId, // Type consistency
      isTitle: s.isTitle,
    })),
  );

  return (
    <NuqsAdapter>
      <FilteredChantList
        initialSongs={allSongs}
        albums={dbAlbums
          .map((album) => ({
            slug: album.slug,
            name: album.name,
            cover: album.imgUrl,
            releaseDate: album.releaseDate,
            songCount: album.songs.length,
          }))
          .sort((a, b) => (b.releaseDate ?? "").localeCompare(a.releaseDate ?? ""))}
      />
    </NuqsAdapter>
  );
}

export const metadata = constructMetadata({
  title: "QWER 응원법 리스트",
  path: "/chants",
  description: "QWER 곡별 공식·비공식 응원법을 검색하고 싱크 가사와 함께 연습하세요.",
});

export default function ChantsPage() {
  return (
    <div className="mx-auto flex min-h-[calc(100svh-128px)] w-full max-w-[1168px] flex-col px-5 pt-6 pb-12 md:min-h-[calc(100svh-72px)] md:px-9 md:pt-9">
      {/* 헤더 */}
      <header className="mb-5">
        <h1 className="text-foreground text-2xl font-bold tracking-tight md:text-3xl">응원법</h1>
      </header>

      <Suspense fallback={<AlbumListSkeleton />}>
        <ChantsDataWrapper />
      </Suspense>
    </div>
  );
}
