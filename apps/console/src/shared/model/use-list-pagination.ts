import { useCallback, useEffect, useMemo, useRef } from "react";
import type { OnChangeFn, PaginationState, SortingState } from "@tanstack/react-table";
import type { SetValues, Values } from "nuqs";

import { listPageSizes, type listPaginationParams } from "./list-pagination";

type Params = ReturnType<typeof listPaginationParams>;

export function useListPagination(
  { page, size, sort }: Values<Params>,
  setQuery: SetValues<Params>,
) {
  const pagination = useMemo<PaginationState>(
    () => ({ pageIndex: page, pageSize: size }),
    [page, size],
  );
  const onSortingChange = useCallback<OnChangeFn<SortingState>>(
    (updater) => {
      void setQuery(
        (previous) => ({
          sort: typeof updater === "function" ? updater(previous.sort) : updater,
          page: 0,
        }),
        { history: "push" },
      );
    },
    [setQuery],
  );
  const onPaginationChange = useCallback<OnChangeFn<PaginationState>>(
    (updater) => {
      void setQuery(
        (previous) => {
          const current = { pageIndex: previous.page, pageSize: previous.size };
          const next = typeof updater === "function" ? updater(current) : updater;
          return {
            page: next.pageSize === previous.size ? Math.max(0, next.pageIndex) : 0,
            size: listPageSizes.find((size) => size === next.pageSize) ?? listPageSizes[0],
          };
        },
        { history: "push" },
      );
    },
    [setQuery],
  );
  const onPageOverflow = useCallback(
    (pageIndex: number) => {
      void setQuery({ page: pageIndex }, { history: "replace" });
    },
    [setQuery],
  );
  return { sorting: sort, pagination, onSortingChange, onPaginationChange, onPageOverflow };
}

/** 편집 후 행의 정렬 위치가 바뀌면 그 행이 있는 페이지를 한 번만 복원한다. */
export function useListPosition(
  prefix: string,
  rows: readonly { id: string }[],
  pagination?: PaginationState,
  onPageOverflow?: (pageIndex: number) => void,
) {
  const restored = useRef(false);
  useEffect(() => {
    if (!pagination) return;
    const { pageSize, pageIndex } = pagination;
    const hash = window.location.hash;
    if (!restored.current && hash.startsWith("#" + prefix)) {
      const id = hash.slice(prefix.length + 1);
      const rowIndex = rows.findIndex((row) => row.id === id);
      const page = Math.floor(rowIndex / pageSize);
      if (rowIndex >= 0 && page !== pageIndex && onPageOverflow) {
        onPageOverflow(page);
        return;
      }
      (document.getElementById(prefix + id) ?? document.querySelector("h1"))?.focus();
    }
    restored.current = true;
    const lastPageIndex = Math.max(0, Math.ceil(rows.length / pageSize) - 1);
    if (pageIndex > lastPageIndex) onPageOverflow?.(lastPageIndex);
  }, [prefix, rows, onPageOverflow, pagination]);
}
