"use client";

import { type ReactNode, useEffect, useMemo } from "react";
import { DataTable } from "@oioi-bwg/ui/data-table";
import type {
  ColumnFiltersState,
  OnChangeFn,
  PaginationState,
  Row,
  RowSelectionState,
  SortingState,
  TableFeatures,
} from "@tanstack/react-table";
import { FileMusic } from "lucide-react";

import type { AdminSongSummary } from "@/entities/song";

import { adminLinks, adminPaths } from "@/shared/config/admin-routes";
import { listPageSizes } from "@/shared/model/list-pagination";
import { useListPosition } from "@/shared/model/use-list-pagination";
import { useMediaQuery } from "@/shared/model/useMediaQuery";
import { Badge } from "@/shared/ui/badge";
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
import { VisibilityIcon } from "@/shared/ui/visibility-icon";

import { withSongList } from "../model/song-list-search-params";

import "./song-title-transition.css";

interface Props {
  songs: AdminSongSummary[];
  search?: string;
  albumFilter?: string;
  sorting?: SortingState;
  pagination?: PaginationState;
  onSortingChange?: OnChangeFn<SortingState>;
  onPaginationChange?: OnChangeFn<PaginationState>;
  onPageOverflow?: (pageIndex: number) => void;
  onRefresh?: () => void;
  refreshing?: boolean;
  returnTo?: string;
  selectionActions?: ReactNode;
  selection: RowSelectionState;
  onSelectionChange: OnChangeFn<RowSelectionState>;
  canManage: boolean;
  hasFilter: boolean;
  onEdit: (song: AdminSongSummary) => void;
  onDelete: (song: AdminSongSummary) => void;
}

function songSearchFilter<TFeatures extends TableFeatures>(
  { original: song }: Row<TFeatures, AdminSongSummary>,
  _columnId: string,
  search: string,
) {
  return [song.title, song.slug ?? "", song.album.name].some((value) =>
    value.toLowerCase().includes(search),
  );
}

songSearchFilter.resolveFilterValue = (search: string) => search.toLowerCase();

function songAlbumFilter<TFeatures extends TableFeatures>(
  { original: song }: Row<TFeatures, AdminSongSummary>,
  _columnId: string,
  albumId: string,
) {
  return song.albumId === albumId;
}

const sortColumns = [
  { id: "title", label: "제목" },
  { id: "album", label: "앨범" },
  { id: "slug", label: "Slug" },
  { id: "order", label: "순서" },
];
const optionalColumns = [
  ...sortColumns.slice(1),
  { id: "type", label: "구분" },
  { id: "isVisible", label: "표시" },
];

const column = createAppColumnHelper<AdminSongSummary>();

function useSongColumns({
  canManage,
  desktop,
  onEdit,
  onDelete,
  returnTo,
}: Pick<Props, "canManage" | "onEdit" | "onDelete" | "returnTo"> & { desktop: boolean }) {
  return useMemo(
    () =>
      column.columns([
        column.display({
          id: "selection",
          header: ({ table }) => (
            <Checkbox
              aria-label="현재 페이지 전체 선택"
              checked={
                table.getIsAllPageRowsSelected() ||
                (table.getIsSomePageRowsSelected() && "indeterminate")
              }
              disabled={!canManage || !table.getRowModel().rows.length}
              onCheckedChange={(v) => table.toggleAllPageRowsSelected(v === true)}
            />
          ),
          size: desktop ? 52 : 40,
          minSize: 40,
          enableSorting: false,
          enableResizing: false,
          meta: { align: "center", label: "선택" },
          cell: ({ row }) => (
            <Checkbox
              aria-label={`${row.original.title} 선택`}
              checked={row.getIsSelected()}
              disabled={!row.getCanSelect()}
              onCheckedChange={(checked) => row.toggleSelected(checked === true)}
            />
          ),
        }),
        column.accessor("title", {
          header: "제목",
          size: desktop ? 280 : 152,
          minSize: 152,
          enableResizing: false,
          meta: { className: "font-medium whitespace-normal" },
          cell: ({ row: { original: song } }) => (
            <>
              <a
                id={"song-" + song.id}
                href={withSongList(adminLinks.song(song.id), returnTo)}
                data-song-title-link
                title={song.title}
                className="text-foreground block truncate underline-offset-4 hover:underline"
              >
                <span className="inline-block max-w-full truncate align-bottom">{song.title}</span>
              </a>
              {!desktop && (
                <>
                  <span
                    className="text-muted-foreground block truncate text-xs"
                    title={song.album.name}
                  >
                    {song.album.name} · {song.order}번
                  </span>
                  {(song.isTitle || song.hasOfficialCheer) && (
                    <span className="text-muted-foreground block text-xs">
                      {[song.isTitle && "타이틀", song.hasOfficialCheer && "응원법"]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  )}
                </>
              )}
            </>
          ),
        }),
        column.accessor((row) => row.album.name, {
          id: "album",
          filterFn: songAlbumFilter,
          header: "앨범",
          size: 212,
          minSize: 160,
          meta: {
            className: "text-muted-foreground text-sm",
          },
          cell: ({ row: { original: song } }) => (
            <span className="block truncate" title={song.album.name}>
              {song.album.name}
            </span>
          ),
        }),
        column.accessor("slug", {
          header: "Slug",
          size: 160,
          minSize: 120,
          meta: {
            className: "text-muted-foreground text-xs",
          },
          cell: ({ row: { original: song } }) => (
            <span className="block truncate" title={song.slug ?? undefined}>
              {song.slug ?? "미지정"}
            </span>
          ),
        }),
        column.display({
          id: "type",
          header: "구분",
          size: 128,
          minSize: 80,
          meta: { align: "center" },
          cell: ({ row: { original: song } }) => (
            <>
              <div className="flex flex-wrap justify-center gap-1">
                {song.isTitle && (
                  <Badge variant="rockation" className="px-1.5 py-0.5 text-xs">
                    타이틀
                  </Badge>
                )}
                {song.hasOfficialCheer && (
                  <Badge variant="q" className="px-1.5 py-0.5 text-xs">
                    응원법
                  </Badge>
                )}
              </div>
            </>
          ),
        }),
        column.accessor("isVisible", {
          header: "표시",
          size: desktop ? 80 : 52,
          minSize: 52,
          enableResizing: desktop,
          maxSize: desktop ? 640 : 52,
          meta: { align: "center" },
          cell: ({ row }) => <VisibilityIcon visible={row.original.isVisible} />,
          enableSorting: false,
        }),
        column.accessor("order", {
          header: "순서",
          size: 112,
          minSize: 112,
          meta: {
            align: "center",
            className: "text-muted-foreground text-sm",
          },
          cell: ({ row: { original: song } }) => <>{song.order}</>,
          sortFn: "basic",
        }),
        column.display({
          id: "actions",
          enableResizing: false,
          header: () => <TableActionsHeader />,
          size: desktop ? 72 : 56,
          minSize: 56,
          meta: { align: "end", label: "관리", className: "md:pr-5!" },
          cell: ({ row: { original: song } }) =>
            canManage && (
              <TableRowActions label={song.title}>
                <TableEditAction onClick={() => onEdit(song)} />
                <TableDeleteAction onClick={() => onDelete(song)} />
              </TableRowActions>
            ),
        }),
      ]),
    [canManage, desktop, onEdit, onDelete, returnTo],
  );
}

export function SongManagerTable({
  songs,
  search = "",
  albumFilter = "all",
  sorting,
  pagination,
  onSortingChange,
  onPaginationChange,
  onPageOverflow,
  onRefresh,
  refreshing,
  returnTo,
  selectionActions,
  selection,
  onSelectionChange,
  canManage,
  hasFilter,
  onEdit,
  onDelete,
}: Props) {
  "use no memo";
  // AppTable은 내부 ref로 options를 읽는다. 자동 memo가 권한/DTO 변경 렌더를 건너뛰지 않게 한다.
  const desktop = useMediaQuery("(min-width: 768px)");
  const settings = useTableSettings();
  useEffect(() => {
    function captureSongTitle(event: PageSwapEvent) {
      const transition = event.viewTransition;
      const destination = event.activation?.entry.url;
      if (!transition || !destination) return;

      const url = new URL(destination);
      if (url.searchParams.has("edit") || !url.pathname.startsWith(`${adminPaths.songList}/`))
        return;
      const link = document.querySelector<HTMLAnchorElement>(
        `[data-song-title-link][href="${CSS.escape(url.pathname + url.search)}"]`,
      );
      const title = link?.firstElementChild;
      if (!(title instanceof HTMLElement)) return;

      title.style.viewTransitionName = "song-title";
      // A history restore can reuse this document and its table.
      void transition.finished
        .finally(() => title.style.removeProperty("view-transition-name"))
        .catch(() => {});
    }
    window.addEventListener("pageswap", captureSongTitle);
    return () => window.removeEventListener("pageswap", captureSongTitle);
  }, []);
  const columns = useSongColumns({ canManage, desktop, onEdit, onDelete, returnTo });
  const columnFilters = useMemo<ColumnFiltersState>(
    () => (albumFilter === "all" ? [] : [{ id: "album", value: albumFilter }]),
    [albumFilter],
  );
  const table = useAppTable({
    columns,
    data: songs,
    state: {
      columnVisibility: desktop
        ? settings.visibility
        : { type: false, order: false, album: false, slug: false },
      ...(sorting ? { sorting } : {}),
      ...(pagination ? { pagination } : {}),
      rowSelection: selection,
      columnFilters,
      globalFilter: search,
    },
    globalFilterFn: songSearchFilter,
    getColumnCanGlobalFilter: (column) => column.id === "title",
    ...(onSortingChange ? { onSortingChange } : {}),
    ...(onPaginationChange ? { onPaginationChange } : {}),
    autoResetPageIndex: !pagination,
    onRowSelectionChange: onSelectionChange,
    enableRowSelection: canManage,
    getRowId: (row) => String(row.id),
    initialState: { pagination: { pageIndex: 0, pageSize: 10 } },
  });
  useListPosition("song-", table.getSortedRowModel().rows, pagination, onPageOverflow);
  const total = table.getSelectedRowModel().rows.length;
  return (
    <DataTable.Root table={table} components={dataTableComponents}>
      <div className="min-w-0 space-y-4">
        <ListResults
          title="곡"
          count={table.getFilteredRowModel().rows.length}
          onRefresh={onRefresh}
          refreshing={refreshing}
          actions={
            <>
              <TableSort
                label="곡 정렬"
                columns={sortColumns}
                sorting={table.state.sorting}
                onSortingChange={table.setSorting}
              />
              <TableSettings settings={settings} columns={optionalColumns} />
            </>
          }
        />
        {total > 0 && (
          <table.Subscribe selector={(state) => state.pagination}>
            {() => {
              const filtered = table.getFilteredSelectedRowModel().rows.length;
              const current = table.getRowModel().rows.filter((row) => row.getIsSelected()).length;
              return (
                <div className="bg-muted flex flex-wrap items-center gap-2 rounded-lg px-3 py-2">
                  <div className="mr-auto">
                    <SelectionSummary total={total} filtered={filtered} current={current} />
                    {total > filtered && (
                      <p className="text-sm">필터 밖 선택도 다운로드에 포함됩니다.</p>
                    )}
                  </div>
                  {selectionActions}
                </div>
              );
            }}
          </table.Subscribe>
        )}
        <AppDataTable
          caption="곡 관리 목록"
          fillWidth="title"
          density={settings.density}
          className="max-md:[&_td]:px-2 max-md:[&_td]:py-1 max-md:[&_th]:px-2"
        >
          <DataTable.Header />
          <DataTable.Body
            emptyState={
              <>
                <FileMusic className="mx-auto mb-2 h-8 w-8 opacity-50" />
                {hasFilter ? "검색 결과가 없습니다." : "등록된 곡이 없습니다."}
              </>
            }
          />
        </AppDataTable>
        <DataTable.Pagination label="곡 목록 페이지" pageSizes={[...listPageSizes]} />
      </div>
    </DataTable.Root>
  );
}
