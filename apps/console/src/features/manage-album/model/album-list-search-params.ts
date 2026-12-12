import type { SortingState } from "@tanstack/react-table";
import {
  createParser,
  createSerializer,
  parseAsIndex,
  parseAsJson,
  parseAsNumberLiteral,
  parseAsString,
} from "nuqs/server";
import { z } from "zod";

const sortingSchema = z
  .array(
    z.object({
      id: z.enum(["name", "slug", "color", "isVisible", "releaseDate"]),
      desc: z.boolean(),
    }),
  )
  .max(5)
  .refine((sorting) => new Set(sorting.map(({ id }) => id)).size === sorting.length);

export const albumListSearchParams = {
  search: parseAsString.withDefault(""),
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

export const serializeAlbumList = createSerializer(albumListSearchParams);
