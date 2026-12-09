import { cache } from "react";
import { getSongDetailBySlug } from "@oioi-bwg/server/services/song-service";
import { notFound } from "next/navigation";
import { NuqsAdapter } from "nuqs/adapters/next/app";

import { LyricsViewerClient } from "@/features/chant-sync";

import { toAlbumViewModel } from "@/entities/album";

import { constructMetadata } from "@/shared/lib/metadata";

import { albumDisplayName } from "../../_lib/album-display-name";

export const dynamic = "force-dynamic";

const getSongDetail = cache(getSongDetailBySlug);

interface SongPageProps {
  params: Promise<{ slug: string }>;
}

/**
 * 동적 메타데이터 생성
 */
export async function generateMetadata({ params }: SongPageProps) {
  const { slug } = await params;
  const song = await getSongDetail(slug);

  if (!song) notFound();

  return constructMetadata({
    title: `QWER ${song.title} 응원법`,
    path: `/songs/${encodeURIComponent(song.slug)}`,
    image: song.album.imgUrl || undefined,
    description: `${song.album.name} 수록곡 '${song.title}'의 응원법을 확인하고 함께 즐겨요.`,
  });
}

/**
 * 사용자용 곡 상세 페이지 (Server Component)
 * 이제 ID가 아닌 고유 Slug를 기반으로 곡을 조회합니다.
 */
export default async function SongDetailPage({ params }: SongPageProps) {
  const { slug } = await params;

  if (!slug) {
    return notFound();
  }

  const song = await getSongDetail(slug);

  if (!song) {
    return notFound();
  }

  return (
    <div className="bg-background mx-auto w-full max-w-[1360px] md:px-9">
      <NuqsAdapter>
        <LyricsViewerClient
          key={song.id}
          song={{
            id: song.id,
            title: song.title,
            youtubeId: song.youtubeId,
            lyrics: song.lyrics,
            cheerGuides: song.cheerGuides,
            hasOfficialCheer: song.hasOfficialCheer,
          }}
          album={{ ...toAlbumViewModel(song.album), name: albumDisplayName(song.album.name) }}
        />
      </NuqsAdapter>
    </div>
  );
}
