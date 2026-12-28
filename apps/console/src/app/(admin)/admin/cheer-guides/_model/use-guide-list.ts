import { useMemo, useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import type { RowSelectionState } from "@tanstack/react-table";
import { useQueryStates } from "nuqs";

import { cheerGuideQueries } from "@/entities/cheer-guide";

import { adminPaths } from "@/shared/config/admin-routes";
import { useListPagination } from "@/shared/model/use-list-pagination";

import { type GuideFilters, initialGuideFilters } from "../_lib/filter-guides";

import { guideListSearchParams, serializeGuideList } from "./guide-list-search-params";

export function useGuideList() {
  const {
    data: { items },
    error,
    refetch,
    isFetching,
  } = useSuspenseQuery(cheerGuideQueries.adminList());
  const [selection, setSelection] = useState<RowSelectionState>({});
  const [query, setFilters] = useQueryStates(guideListSearchParams, { scroll: false });
  const { search, mode, source, publication } = query;
  const filters = useMemo(
    () => ({ search, mode, source, publication }),
    [search, mode, source, publication],
  );
  const pagination = useListPagination(query, setFilters);
  return {
    guides: items,
    error,
    refetch,
    isFetching,
    selection,
    setSelection,
    selected: items.filter((guide) => selection[guide.id]),
    filters,
    ...pagination,
    returnTo: serializeGuideList(adminPaths.guideList, query),
    total: items.length,
    hasFilter: Object.keys(filters).some(
      (key) =>
        filters[key as keyof GuideFilters] !== initialGuideFilters[key as keyof GuideFilters],
    ),
    applyFilters: (values: Omit<GuideFilters, "search"> & { search?: string }) =>
      setFilters(
        {
          search: values.search ?? search,
          mode: guideListSearchParams.mode.parse(values.mode) ?? "all",
          source: guideListSearchParams.source.parse(values.source) ?? "all",
          publication: guideListSearchParams.publication.parse(values.publication) ?? "all",
          page: 0,
        },
        { history: "push" },
      ),
    changeFilter: (key: keyof GuideFilters, value: string) =>
      setFilters(
        { [key]: guideListSearchParams[key].parse(value) ?? "all", page: 0 },
        {
          history: key === "search" ? "replace" : "push",
        },
      ),
  };
}
