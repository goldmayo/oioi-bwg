import type { SortingState } from "@tanstack/react-table";
import { createParser, parseAsIndex, parseAsJson, parseAsNumberLiteral } from "nuqs/server";
import { z } from "zod";

export const listPageSizes = [10, 20, 50] as const;

export function listPaginationParams(sortable: readonly [string, ...string[]]) {
  const sortingSchema = z
    .array(z.object({ id: z.enum(sortable), desc: z.boolean() }))
    .max(sortable.length)
    .refine((sorting) => new Set(sorting.map(({ id }) => id)).size === sorting.length);
  return {
    sort: parseAsJson<SortingState>(sortingSchema).withDefault([]),
    page: createParser({
      parse: (value) =>
        /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value))
          ? parseAsIndex.parse(value)
          : null,
      serialize: parseAsIndex.serialize,
    }).withDefault(0),
    size: parseAsNumberLiteral(listPageSizes).withDefault(listPageSizes[0]),
  };
}
