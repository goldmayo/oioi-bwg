import { createSerializer, parseAsString } from "nuqs/server";

import { listPaginationParams } from "@/shared/model/list-pagination";

export const albumListSearchParams = {
  search: parseAsString.withDefault(""),
  ...listPaginationParams(["name", "slug", "releaseDate"]),
};

export const serializeAlbumList = createSerializer(albumListSearchParams);
