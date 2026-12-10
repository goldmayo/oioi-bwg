import { useMemo, useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import type {
  OnChangeFn,
  PaginationState,
  RowSelectionState,
  SortingState,
} from "@tanstack/react-table";
import { useQueryStates } from "nuqs";

import { cheerGuideQueries } from "@/entities/cheer-guide";

import { adminPaths } from "@/shared/config/admin-routes";

import { filterGuides, type GuideFilters, initialGuideFilters } from "../_lib/filter-guides";

import { guideListSearchParams, serializeGuideList } from "./guide-list-search-params";

export function useGuideList() {
  const {
    data: { items },
  } = useSuspenseQuery(cheerGuideQueries.adminList());
  const [selection, setSelection] = useState<RowSelectionState>({});
  const [query, setFilters] = useQueryStates(guideListSearchParams, { scroll: false });
  const { search, mode, source, publication, sort, page, size } = query;
  const filters = useMemo(
    () => ({ search, mode, source, publication }),
    [search, mode, source, publication],
  );
  const guides = useMemo(() => filterGuides(items, filters), [items, filters]);
  const pagination: PaginationState = {
    pageIndex: Math.min(page, Math.max(0, Math.ceil(guides.length / size) - 1)),
    pageSize: size,
  };
  const onSortingChange: OnChangeFn<SortingState> = (updater) => {
    void setFilters(
      (previous) => ({
        sort: typeof updater === "function" ? updater(previous.sort) : updater,
        page: 0,
      }),
      { history: "push" },
    );
  };
  const onPaginationChange: OnChangeFn<PaginationState> = (updater) => {
    void setFilters(
      (previous) => {
        const current = {
          pageIndex: Math.min(
            previous.page,
            Math.max(0, Math.ceil(guides.length / previous.size) - 1),
          ),
          pageSize: previous.size,
        };
        const next = typeof updater === "function" ? updater(current) : updater;
        return {
          page: next.pageSize === previous.size ? Math.max(0, next.pageIndex) : 0,
          size: guideListSearchParams.size.parse(String(next.pageSize)) ?? 10,
        };
      },
      { history: "push" },
    );
  };
  return {
    guides,
    selection,
    setSelection,
    selected: items.filter((guide) => selection[guide.id]),
    filters,
    sorting: sort,
    pagination,
    onSortingChange,
    onPaginationChange,
    returnTo: serializeGuideList(adminPaths.guideList, { ...query, page: pagination.pageIndex }),
    total: items.length,
    hasFilter: Object.keys(filters).some(
      (key) =>
        filters[key as keyof GuideFilters] !== initialGuideFilters[key as keyof GuideFilters],
    ),
    applyFilters: (values: Omit<GuideFilters, "search">) =>
      setFilters(
        {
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
