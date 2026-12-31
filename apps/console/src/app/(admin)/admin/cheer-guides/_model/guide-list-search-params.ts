import { createLoader, createSerializer, parseAsString, parseAsStringLiteral } from "nuqs/server";

import { adminPaths } from "@/shared/config/admin-routes";
import { safeReturnPath } from "@/shared/lib/safe-return-path";
import { listPaginationParams } from "@/shared/model/list-pagination";

export const guideListSearchParams = {
  search: parseAsString.withDefault(""),
  mode: parseAsStringLiteral(["all", "CONCERT", "FESTIVAL"]).withDefault("all"),
  source: parseAsStringLiteral(["all", "OFFICIAL", "FANDOM", "NONE"]).withDefault("all"),
  publication: parseAsStringLiteral(["all", "PUBLISH", "UNPUBLISH", "NONE"]).withDefault("all"),
  ...listPaginationParams(["song", "mode", "source", "publication"]),
};
export const serializeGuideList = createSerializer(guideListSearchParams);
const loadGuideList = createLoader(guideListSearchParams);

export function getGuideListReturn(input: string | string[] | undefined) {
  const list = adminPaths.guideList;
  const href = safeReturnPath(input, list, [list]);
  const query = new URLSearchParams(href.slice(list.length).split("#", 1)[0]);
  return serializeGuideList(list, loadGuideList(query));
}
