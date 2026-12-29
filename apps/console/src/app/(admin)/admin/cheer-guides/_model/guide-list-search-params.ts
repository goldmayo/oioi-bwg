import { createSerializer, parseAsString, parseAsStringLiteral } from "nuqs/server";

import { listPaginationParams } from "@/shared/model/list-pagination";

export const guideListSearchParams = {
  search: parseAsString.withDefault(""),
  mode: parseAsStringLiteral(["all", "CONCERT", "FESTIVAL"]).withDefault("all"),
  source: parseAsStringLiteral(["all", "OFFICIAL", "FANDOM", "NONE"]).withDefault("all"),
  publication: parseAsStringLiteral(["all", "PUBLISH", "UNPUBLISH", "NONE"]).withDefault("all"),
  ...listPaginationParams(["song", "mode", "source", "publication"]),
};
export const serializeGuideList = createSerializer(guideListSearchParams);
