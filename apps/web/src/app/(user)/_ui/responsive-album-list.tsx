import type { Album } from "@/entities/album";

import { AlbumCard } from "./album-card";
export function ResponsiveAlbumList({ albums }: { albums: Album[] }) {
  return (
    <section className="home-catalog" aria-labelledby="albums-title">
      <h2 id="albums-title">응원법</h2>
      {albums.length ? (
        <ul className="home-albums" aria-label="앨범">
          {albums.map((album) => (
            <li key={album.imageSlug}>
              <AlbumCard album={album} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground py-8">아직 공개된 앨범이 없어요.</p>
      )}
    </section>
  );
}
