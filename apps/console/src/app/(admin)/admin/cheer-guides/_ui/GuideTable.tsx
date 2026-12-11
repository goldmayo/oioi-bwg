"use client";
import { useEffect, useMemo } from "react";
import { DataTable } from "@oioi-bwg/ui/data-table";
import type {
  ColumnFiltersState,
  OnChangeFn,
  PaginationState,
  RowSelectionState,
  SortingState,
} from "@tanstack/react-table";
import { filterFn_equals } from "@tanstack/react-table";

import type { AdminCheerGuideSummary } from "@/entities/cheer-guide";

import { adminLinks, adminPaths } from "@/shared/config/admin-routes";
import { useMediaQuery } from "@/shared/model/useMediaQuery";
import { Checkbox } from "@/shared/ui/checkbox";
import {
  AppDataTable,
  createAppColumnHelper,
  dataTableComponents,
  useAppTable,
} from "@/shared/ui/data-table";
import {
  TableActionsHeader,
  TableDeleteAction,
  TableEditAction,
  TableRowActions,
} from "@/shared/ui/table-row-actions";

import { type GuideFilters, guideHistoryFilter, guideSearchFilter } from "../_lib/filter-guides";

const column = createAppColumnHelper<AdminCheerGuideSummary>();

function guideEditorHref(guide: AdminCheerGuideSummary, returnTo?: string) {
  if (guide.draftEditorAvailable)
    return adminLinks.guideEdit(guide.id, returnTo ?? adminPaths.guideList);
  if (guide.editorAvailable && guide.song.slug) {
    const href = adminLinks.songLyrics(guide.song.slug, guide.id);
    return returnTo ? `${href}&${new URLSearchParams({ returnTo })}` : href;
  }
}

function modeLabel(guide: AdminCheerGuideSummary) {
  return guide.mode === "CONCERT" ? "콘서트" : "페스티벌";
}

function sourceLabel(guide: AdminCheerGuideSummary) {
  if (!guide.currentPublication) return "—";
  return guide.currentPublication.sourceType === "OFFICIAL" ? "공식" : "팬덤";
}

function PublicationState({ guide }: { guide: AdminCheerGuideSummary }) {
  const action = guide.currentPublication?.action;
  const label = action ? (action === "PUBLISH" ? "공개 중" : "공개 중단") : "이력 없음";
  return (
    <span className="text-foreground inline-flex items-center gap-1.5 text-xs font-semibold">
      <span
        aria-hidden
        className={`size-2 rounded-full border ${action === "PUBLISH" ? "border-success bg-success" : "border-muted-foreground"}`}
      />
      {label}
    </span>
  );
}

export function GuideTable({
  guides,
  filters,
  selectedCount,
  sorting,
  pagination,
  onSortingChange,
  onPaginationChange,
  onPageOverflow,
  returnTo,
  canManage,
  hasFilter,
  selection,
  onSelectionChange,
  onDelete,
}: {
  guides: AdminCheerGuideSummary[];
  filters: GuideFilters;
  selectedCount: number;
  sorting?: SortingState;
  pagination?: PaginationState;
  onSortingChange?: OnChangeFn<SortingState>;
  onPaginationChange?: OnChangeFn<PaginationState>;
  onPageOverflow?: (pageIndex: number) => void;
  returnTo?: string;
  canManage: boolean;
  hasFilter: boolean;
  selection: RowSelectionState;
  onSelectionChange: OnChangeFn<RowSelectionState>;
  onDelete: (guide: AdminCheerGuideSummary) => void;
}) {
  "use no memo";
  const wide = useMediaQuery("(min-width: 768px)");
  const columns = useMemo(
    () =>
      column.columns([
        column.display({
          id: "selection",
          header: "선택",
          size: wide ? 56 : 40,
          minSize: 40,
          enableResizing: false,
          meta: { align: "center" },
          cell: ({ row }) => (
            <Checkbox
              aria-label={`${row.original.song.title} ${row.original.mode === "CONCERT" ? "콘서트" : "페스티벌"} 응원법 선택`}
              checked={row.getIsSelected()}
              disabled={!row.getCanSelect()}
              onCheckedChange={(checked) => row.toggleSelected(checked === true)}
            />
          ),
        }),
        column.accessor((guide) => guide.song.title, {
          id: "song",
          header: "곡",
          size: wide ? 310 : 194,
          minSize: 160,
          cell: ({ row: { original: guide } }) => {
            const { song } = guide;
            const href = canManage ? guideEditorHref(guide, returnTo) : undefined;
            return (
              <div className="min-w-0">
                {href ? (
                  <a
                    href={href}
                    title={song.title}
                    className="text-foreground focus-visible:ring-ring block truncate rounded-sm font-medium underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none"
                  >
                    {song.title || "제목 없음"}
                  </a>
                ) : (
                  <span title={song.title} className="text-foreground block truncate font-medium">
                    {song.title || "제목 없음"}
                  </span>
                )}
                <span
                  className="text-muted-foreground block truncate text-xs"
                  title={song.albumName}
                >
                  {song.albumName}
                </span>
                {!wide && (
                  <div className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-2 text-xs">
                    <span>
                      {modeLabel(guide)}
                      {guide.currentPublication && ` · ${sourceLabel(guide)}`}
                    </span>
                    <PublicationState guide={guide} />
                  </div>
                )}
              </div>
            );
          },
        }),
        column.accessor("mode", {
          filterFn: filterFn_equals,
          header: "모드",
          meta: { align: "center" },
          size: 120,
          minSize: 96,
          cell: ({ row }) => modeLabel(row.original),
        }),
        column.accessor((guide) => guide.currentPublication?.sourceType ?? "", {
          id: "source",
          filterFn: guideHistoryFilter,
          header: "출처",
          size: 140,
          minSize: 112,
          meta: { align: "center" },
          cell: ({ row }) => sourceLabel(row.original),
        }),
        column.accessor((guide) => guide.currentPublication?.action ?? "", {
          id: "publication",
          filterFn: guideHistoryFilter,
          header: "공개 상태",
          size: 150,
          minSize: 125,
          meta: { align: "center" },
          cell: ({ row }) => <PublicationState guide={row.original} />,
        }),
        column.display({
          id: "actions",
          enableResizing: false,
          header: () => <TableActionsHeader />,
          meta: { align: "end", label: "관리", className: "pr-5!" },
          size: wide ? 72 : 48,
          minSize: 72,
          cell: ({ row: { original: guide } }) => {
            const editorHref = guideEditorHref(guide, returnTo);
            return (
              canManage && (
                <TableRowActions
                  label={`${guide.song.title} ${guide.mode === "CONCERT" ? "콘서트" : "페스티벌"} 응원법`}
                >
                  {editorHref && <TableEditAction href={editorHref} />}
                  <TableDeleteAction
                    disabled={!guide.deletable}
                    title={
                      guide.deletable
                        ? "응원법 삭제"
                        : "내용 또는 공개 이력이 있는 응원법은 삭제할 수 없습니다."
                    }
                    onClick={() => onDelete(guide)}
                  />
                </TableRowActions>
              )
            );
          },
        }),
      ]),
    [canManage, wide, onDelete, returnTo],
  );
  const columnFilters = useMemo<ColumnFiltersState>(
    () =>
      [
        { id: "mode", value: filters.mode },
        { id: "source", value: filters.source },
        { id: "publication", value: filters.publication },
      ].filter(({ value }) => value !== "all"),
    [filters.mode, filters.source, filters.publication],
  );
  const table = useAppTable({
    columns,
    data: guides,
    state: {
      rowSelection: selection,
      columnFilters,
      globalFilter: filters.search,
      ...(sorting ? { sorting } : {}),
      ...(pagination ? { pagination } : {}),
      columnVisibility: { mode: wide, source: wide, publication: wide },
    },
    globalFilterFn: guideSearchFilter,
    getColumnCanGlobalFilter: (column) => column.id === "song",
    ...(onSortingChange ? { onSortingChange } : {}),
    ...(onPaginationChange ? { onPaginationChange } : {}),
    autoResetPageIndex: !pagination,
    onRowSelectionChange: onSelectionChange,
    enableRowSelection: canManage,
    getRowId: (guide) => guide.id,
    initialState: { pagination: { pageIndex: 0, pageSize: 10 } },
  });
  useEffect(() => {
    if (!pagination) return;
    const lastPageIndex = Math.max(
      0,
      Math.ceil(table.getFilteredRowModel().rows.length / pagination.pageSize) - 1,
    );
    if (pagination.pageIndex > lastPageIndex) onPageOverflow?.(lastPageIndex);
  }, [guides, filters, onPageOverflow, pagination, table]);
  return (
    <DataTable.Root table={table} components={dataTableComponents}>
      <div className="min-w-0 space-y-4">
        {selectedCount > 0 && (
          <table.Subscribe selector={(state) => state}>
            {() => {
              const filteredSelectedCount = table.getFilteredSelectedRowModel().rows.length;
              return (
                <p role="status" className="text-muted-foreground text-sm">
                  현재 조건 안 {filteredSelectedCount}개 · 조건 밖{" "}
                  {selectedCount - filteredSelectedCount}개
                  {selectedCount > filteredSelectedCount && (
                    <span className="block">선택 삭제에는 조건 밖 항목도 포함됩니다.</span>
                  )}
                </p>
              );
            }}
          </table.Subscribe>
        )}
        {!wide && (
          <label className="text-muted-foreground flex items-center justify-end gap-2 text-sm">
            정렬
            <select
              aria-label="응원법 정렬"
              className="bg-card text-foreground min-h-11 rounded-md border px-2"
              value={
                table.state.sorting[0]
                  ? `${table.state.sorting[0].id}-${table.state.sorting[0].desc ? "desc" : "asc"}`
                  : ""
              }
              onChange={(event) => {
                const [id, order] = event.target.value.split("-");
                table.setSorting(id ? [{ id, desc: order === "desc" }] : []);
              }}
            >
              <option value="">기본 순서</option>
              {[
                ["song", "곡"],
                ["mode", "모드"],
                ["source", "출처"],
                ["publication", "공개 상태"],
              ].map(([id, label]) => (
                <optgroup key={id} label={label}>
                  <option value={id + "-asc"}>{label} 오름차순</option>
                  <option value={id + "-desc"}>{label} 내림차순</option>
                </optgroup>
              ))}
            </select>
          </label>
        )}
        <AppDataTable
          caption="응원법 관리 목록"
          className="max-md:[&_td]:h-auto max-md:[&_td]:px-2 max-md:[&_td]:py-3 max-md:[&_th]:px-2"
        >
          <DataTable.Header />
          <DataTable.Body
            padToPageSize={wide}
            emptyState={hasFilter ? "검색 결과가 없습니다." : "등록된 응원법이 없습니다."}
          />
        </AppDataTable>
        <DataTable.Pagination label="응원법 목록 페이지" pageSizes={[10, 20, 50]} />
      </div>
    </DataTable.Root>
  );
}
