"use client";
import { type ReactNode, useMemo } from "react";
import { DataTable } from "@oioi-bwg/ui/data-table";
import type {
  ColumnFiltersState,
  OnChangeFn,
  PaginationState,
  RowSelectionState,
  SortingState,
} from "@tanstack/react-table";
import { filterFn_equals } from "@tanstack/react-table";
import { Disc3, MicVocal, Tent } from "lucide-react";

import type { AdminCheerGuideSummary } from "@/entities/cheer-guide";

import { adminLinks, adminPaths } from "@/shared/config/admin-routes";
import { cn } from "@/shared/lib/utils";
import { useListPosition } from "@/shared/model/use-list-pagination";
import { useMediaQuery } from "@/shared/model/useMediaQuery";
import { Checkbox } from "@/shared/ui/checkbox";
import {
  AppDataTable,
  createAppColumnHelper,
  dataTableComponents,
  useAppTable,
} from "@/shared/ui/data-table";
import { ListResults, SelectionSummary } from "@/shared/ui/list-layout";
import {
  TableActionsHeader,
  TableDeleteAction,
  TableEditAction,
  TableRowActions,
} from "@/shared/ui/table-row-actions";
import { TableSettings, TableSort, useTableSettings } from "@/shared/ui/table-settings";

import {
  guideChoices,
  type GuideFilters,
  guideHistoryFilter,
  guideSearchFilter,
} from "../_lib/filter-guides";

const sortColumns = [
  { id: "song", label: "곡" },
  ...guideChoices.map(({ key, label }) => ({ id: key, label })),
];
const column = createAppColumnHelper<AdminCheerGuideSummary>();

function guideEditorHref(guide: AdminCheerGuideSummary, returnTo?: string) {
  if (returnTo) returnTo += "#guide-" + guide.id;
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
    <span
      className={cn(
        "text-muted-foreground inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium",
        action === "PUBLISH" ? "bg-success/10 text-success" : action ? "bg-muted" : "",
      )}
    >
      <span
        aria-hidden
        className={cn("size-1.5 rounded-full border border-current", action && "bg-current")}
      />
      {label}
    </span>
  );
}

type GuideTableProps = {
  guides: AdminCheerGuideSummary[];
  filters: GuideFilters;
  selectedCount: number;
  selectionActions?: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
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
};

function useGuideColumns({
  canManage,
  onDelete,
  returnTo,
  wide,
  cover,
}: Pick<GuideTableProps, "canManage" | "onDelete" | "returnTo"> & {
  wide: boolean;
  cover: boolean;
}) {
  return useMemo(
    () =>
      column.columns([
        column.display({
          id: "selection",
          header: ({ table }) =>
            canManage && table.getRowModel().rows.length > 0 ? (
              <Checkbox
                aria-label="현재 페이지 전체 선택"
                checked={
                  table.getIsAllPageRowsSelected() ||
                  (table.getIsSomePageRowsSelected() && "indeterminate")
                }
                onCheckedChange={(v) => table.toggleAllPageRowsSelected(v === true)}
              />
            ) : (
              <span className="sr-only">선택</span>
            ),
          size: wide ? 48 : 40,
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
          size: wide ? 200 : 140,
          minSize: 136,
          enableResizing: false,
          cell: ({ row: { original: guide } }) => {
            const { song } = guide;
            const href = canManage ? guideEditorHref(guide, returnTo) : undefined;
            return (
              <div className="flex min-w-0 items-center gap-2 md:gap-3">
                {cover && (
                  <span
                    aria-hidden
                    className="bg-muted text-muted-foreground relative grid size-8 shrink-0 place-items-center overflow-hidden rounded-md md:size-[calc(var(--data-table-row-height)*0.64)]"
                  >
                    <Disc3 className="size-4" />
                    {song.albumImageUrl?.startsWith("https://") && (
                      // oxlint-disable-next-line nextjs/no-img-element -- 관리 표지는 CDN 원본에서 불러온다.
                      <img
                        alt=""
                        key={song.albumImageUrl}
                        src={song.albumImageUrl}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 size-full object-cover"
                        onError={(e) => {
                          e.currentTarget.hidden = true;
                        }}
                      />
                    )}
                  </span>
                )}
                <div className="min-w-0 text-left">
                  {href ? (
                    <a
                      href={href}
                      id={"guide-" + guide.id}
                      title={song.title}
                      className="text-foreground focus-visible:ring-ring block scroll-mt-16 truncate rounded-sm font-semibold underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none max-md:line-clamp-2 max-md:break-keep max-md:whitespace-normal"
                    >
                      {song.title || "제목 없음"}
                    </a>
                  ) : (
                    <span
                      title={song.title}
                      className="text-foreground block truncate font-semibold max-md:line-clamp-2 max-md:break-keep max-md:whitespace-normal"
                    >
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
              </div>
            );
          },
        }),
        column.accessor("mode", {
          filterFn: filterFn_equals,
          header: "공연 모드",
          meta: { align: "center" },
          size: 156,
          minSize: 96,
          cell: ({ row }) => {
            const Icon = row.original.mode === "CONCERT" ? MicVocal : Tent;
            return (
              <span className="inline-flex items-center gap-2">
                <Icon aria-hidden className="text-muted-foreground size-4" />
                {modeLabel(row.original)}
              </span>
            );
          },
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
          size: 168,
          minSize: 125,
          meta: { align: "center" },
          cell: ({ row }) => <PublicationState guide={row.original} />,
        }),
        column.display({
          id: "actions",
          enableResizing: false,
          header: () => <TableActionsHeader />,
          meta: { align: "end", label: "관리", className: "md:pr-5!" },
          size: wide ? 72 : 48,
          minSize: 48,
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
    [canManage, wide, onDelete, returnTo, cover],
  );
}

export function GuideTable({
  guides,
  filters,
  selectedCount,
  selectionActions,
  onRefresh,
  refreshing,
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
}: GuideTableProps) {
  "use no memo";
  const wide = useMediaQuery("(min-width: 768px)");
  const settings = useTableSettings();
  const cover = settings.visibility.cover !== false;
  const columns = useGuideColumns({ canManage, onDelete, returnTo, wide, cover });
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
      columnVisibility: wide
        ? settings.visibility
        : { mode: false, source: false, publication: false },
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
  useListPosition("guide-", table.getSortedRowModel().rows, pagination, onPageOverflow);
  return (
    <DataTable.Root table={table} components={dataTableComponents}>
      <div className="min-w-0 space-y-3">
        <table.Subscribe selector={(state) => state}>
          {() => {
            const filtered = table.getFilteredSelectedRowModel().rows.length;
            const current = table.getRowModel().rows.filter((row) => row.getIsSelected()).length;
            return (
              <>
                <ListResults
                  title="응원법"
                  count={table.getFilteredRowModel().rows.length}
                  onRefresh={onRefresh}
                  refreshing={refreshing}
                  actions={
                    <>
                      <TableSort
                        label="응원법 정렬"
                        columns={sortColumns}
                        sorting={table.state.sorting}
                        onSortingChange={(updater) => table.setSorting(updater)}
                      />
                      <TableSettings
                        settings={settings}
                        columns={[...sortColumns.slice(1), { id: "cover", label: "앨범 표지" }]}
                      />
                    </>
                  }
                />
                {selectedCount > 0 && (
                  <div className="bg-muted flex flex-wrap items-center justify-between gap-2 rounded-md p-3">
                    <div>
                      <SelectionSummary
                        total={selectedCount}
                        filtered={filtered}
                        current={current}
                      />
                      {filtered < selectedCount && (
                        <p className="text-muted-foreground text-xs">
                          선택 삭제에는 필터 밖 항목도 포함됩니다.
                        </p>
                      )}
                    </div>
                    {selectionActions}
                  </div>
                )}
              </>
            );
          }}
        </table.Subscribe>
        <AppDataTable
          fillWidth="song"
          density={settings.density}
          caption="응원법 관리 목록"
          className="max-md:[&_td]:h-auto max-md:[&_td]:px-1 max-md:[&_td]:py-[calc(var(--data-table-row-height)*0.17)] max-md:[&_th]:px-1"
        >
          <DataTable.Header />
          <DataTable.Body
            padToPageSize={false}
            emptyState={hasFilter ? "검색 결과가 없습니다." : "등록된 응원법이 없습니다."}
          />
        </AppDataTable>
        <DataTable.Pagination label="응원법 목록 페이지" pageSizes={[10, 20, 50]} />
      </div>
    </DataTable.Root>
  );
}
