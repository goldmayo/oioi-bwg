import type { AlbumSong } from "@/entities/album";

export type ChantSong = AlbumSong & { albumSlug: string; albumName: string; albumCover: string };
export type ChantAlbum = {
  slug: string;
  name: string;
  cover: string;
  releaseDate: string | null;
  songCount: number;
};
export type ChantFilter = { album: string; title: boolean };

export function filterChants(songs: ChantSong[], query: string, filter: ChantFilter) {
  const term = query.trim().toLocaleLowerCase();
  return songs.filter(
    (song) =>
      (!filter.album || song.albumSlug === filter.album) &&
      (!filter.title || song.isTitle) &&
      (!term ||
        song.title.toLocaleLowerCase().includes(term) ||
        song.albumName.toLocaleLowerCase().includes(term)),
  );
}
