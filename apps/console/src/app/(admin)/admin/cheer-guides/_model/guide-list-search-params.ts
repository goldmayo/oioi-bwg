import type { SortingState } from "@tanstack/react-table";
import {
  createParser,
  createSerializer,
  parseAsIndex,
  parseAsJson,
  parseAsNumberLiteral,
  parseAsString,
  parseAsStringLiteral,
} from "nuqs/server";
import { z } from "zod";

const sortingSchema = z
  .array(z.object({ id: z.enum(["song", "mode", "source", "publication"]), desc: z.boolean() }))
  .max(4)
  .refine((sorting) => new Set(sorting.map(({ id }) => id)).size === sorting.length);

export const guideListSearchParams = {
  search: parseAsString.withDefault(""),
  mode: parseAsStringLiteral(["all", "CONCERT", "FESTIVAL"]).withDefault("all"),
  source: parseAsStringLiteral(["all", "OFFICIAL", "FANDOM", "NONE"]).withDefault("all"),
  publication: parseAsStringLiteral(["all", "PUBLISH", "UNPUBLISH", "NONE"]).withDefault("all"),
  sort: parseAsJson<SortingState>(sortingSchema).withDefault([]),
  page: createParser({
    parse: (value) =>
      /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value))
        ? parseAsIndex.parse(value)
        : null,
    serialize: parseAsIndex.serialize,
  }).withDefault(0),
  size: parseAsNumberLiteral([10, 20, 50]).withDefault(10),
};

export const serializeGuideList = createSerializer(guideListSearchParams);
