import { listVisibleAlbumsWithSongs } from "@oioi-bwg/server/services/album-service";
import { NuqsAdapter } from "nuqs/adapters/next/app";

import { toAlbumViewModel } from "@/entities/album";

import { constructMetadata } from "@/shared/lib/metadata";

import { Discography } from "./_ui/discography";

export const dynamic = "force-dynamic";
export const metadata = constructMetadata({
  title: "QWER 디스코그래피",
  path: "/albums",
  description: "QWER의 앨범을 둘러보고 곡별 응원법을 찾아보세요.",
});

export default async function AlbumsPage() {
  const albums = (await listVisibleAlbumsWithSongs())
    .map(toAlbumViewModel)
    .filter((album) => album.songs.length > 0)
    .sort((a, b) => (b.releaseDate ?? "").localeCompare(a.releaseDate ?? ""));
  return (
    <NuqsAdapter>
      <Discography albums={albums} />
    </NuqsAdapter>
  );
}
