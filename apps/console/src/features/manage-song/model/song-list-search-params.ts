import { createParser, createSerializer, parseAsString } from "nuqs/server";

import { adminPaths } from "@/shared/config/admin-routes";
import { listPaginationParams } from "@/shared/model/list-pagination";

export const songListSearchParams = {
  search: parseAsString.withDefault(""),
  album: createParser({ parse: (value) => value || null, serialize: String }).withDefault("all"),
  ...listPaginationParams(["title", "album", "slug", "order"]),
};

export const serializeSongList = createSerializer(songListSearchParams);

export function withSongList(href: string, returnTo?: string) {
  if (!returnTo || returnTo === adminPaths.songList) return href;
  return href + (href.includes("?") ? "&" : "?") + new URLSearchParams({ returnTo });
}
