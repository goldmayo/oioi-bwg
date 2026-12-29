"use client";

import { useMemo } from "react";
import { DataTable } from "@oioi-bwg/ui/data-table";
import type {
  OnChangeFn,
  PaginationState,
  Row,
  SortingState,
  TableFeatures,
} from "@tanstack/react-table";

import type { AdminAlbumSummary } from "@/entities/album";

import { adminLinks, adminPaths } from "@/shared/config/admin-routes";
import { formatDate } from "@/shared/lib/utils";
import { listPageSizes } from "@/shared/model/list-pagination";
import { useListPosition } from "@/shared/model/use-list-pagination";
import { useMediaQuery } from "@/shared/model/useMediaQuery";
import {
  AppDataTable,
  createAppColumnHelper,
  dataTableComponents,
  useAppTable,
} from "@/shared/ui/data-table";
import { ListResults } from "@/shared/ui/list-layout";
import {
  TableActionsHeader,
  TableDeleteAction,
  TableEditAction,
  TableRowActions,
} from "@/shared/ui/table-row-actions";
import { TableSettings, TableSort, useTableSettings } from "@/shared/ui/table-settings";
import { VisibilityIcon } from "@/shared/ui/visibility-icon";

interface Props {
  albums: AdminAlbumSummary[];
  search?: string;
  sorting?: SortingState;
  pagination?: PaginationState;
  onSortingChange?: OnChangeFn<SortingState>;
  onPaginationChange?: OnChangeFn<PaginationState>;
  onPageOverflow?: (pageIndex: number) => void;
  onRefresh?: () => void;
  refreshing?: boolean;
  canManage: boolean;
  hasFilter: boolean;
  returnTo?: string;
  onDelete: (album: AdminAlbumSummary) => void;
}

function albumSearchFilter<TFeatures extends TableFeatures>(
  { original: album }: Row<TFeatures, AdminAlbumSummary>,
  _columnId: string,
  search: string,
) {
  return [album.name, album.slug].some((value) => value.toLowerCase().includes(search));
}

albumSearchFilter.resolveFilterValue = (search: string) => search.toLowerCase();

const sortColumns = [
  { id: "name", label: "이름" },
  { id: "slug", label: "Slug" },
  { id: "releaseDate", label: "발매일" },
];
const optionalColumns = [
  ...sortColumns.slice(1),
  { id: "color", label: "색상" },
  { id: "isVisible", label: "표시" },
];

function albumEditHref(id: string, list: string) {
  const returnTo = list + "#album-" + id;
  return `${adminLinks.albumEdit(id)}?${new URLSearchParams({ returnTo })}`;
}

const column = createAppColumnHelper<AdminAlbumSummary>();

export function AlbumManagerTable({
  albums,
  search = "",
  sorting,
  pagination,
  onSortingChange,
  onPaginationChange,
  onPageOverflow,
  onRefresh,
  refreshing,
  canManage,
  hasFilter,
  returnTo = adminPaths.albumList,
  onDelete,
}: Props) {
  "use no memo";
  // AppTable은 내부 ref로 options를 읽는다. 자동 memo가 권한/DTO 변경 렌더를 건너뛰지 않게 한다.
  const desktop = useMediaQuery("(min-width: 768px)");
  const settings = useTableSettings();
  const columns = useMemo(
    () =>
      column.columns([
        column.accessor("name", {
          header: "이름",
          size: desktop ? 280 : 136,
          minSize: 136,
          enableResizing: false,
          meta: { className: "font-medium whitespace-normal" },
          cell: ({ row: { original: album } }) => (
            <>
              {canManage ? (
                <a
                  className="text-foreground block truncate underline-offset-4 hover:underline"
                  id={"album-" + album.id}
                  href={albumEditHref(album.id, returnTo)}
                  title={album.name}
                >
                  {album.name}
                </a>
              ) : (
                <span className="block truncate" title={album.name}>
                  {album.name}
                </span>
              )}
              {!desktop && (
                <span className="text-muted-foreground block truncate text-xs" title={album.slug}>
                  {album.slug} · {formatDate(album.releaseDate)}
                </span>
              )}
            </>
          ),
        }),
        column.accessor("slug", {
          header: "Slug",
          size: 176,
          minSize: 120,
          meta: {
            className: "text-muted-foreground text-xs",
          },
          cell: ({ row: { original: album } }) => (
            <span className="block truncate" title={album.slug}>
              {album.slug}
            </span>
          ),
        }),
        column.accessor("color", {
          header: "색상",
          meta: { align: "center" },
          size: desktop ? 72 : 52,
          minSize: 52,
          enableResizing: desktop,
          maxSize: desktop ? 640 : 52,
          cell: ({ row: { original: album } }) => (
            <>
              <div
                className="mx-auto h-5 w-5 rounded-md border"
                style={{ backgroundColor: album.color }}
                title={album.color}
              />
            </>
          ),
          enableSorting: false,
        }),
        column.accessor("isVisible", {
          header: "표시",
          size: desktop ? 80 : 52,
          minSize: 52,
          enableResizing: desktop,
          maxSize: desktop ? 640 : 52,
          meta: { align: "center" },
          cell: ({ row: { original: album } }) => <VisibilityIcon visible={album.isVisible} />,
          enableSorting: false,
        }),
        column.accessor("releaseDate", {
          header: "발매일",
          size: 128,
          minSize: 112,
          meta: {
            align: "center",
            className: "text-muted-foreground text-sm",
          },
          cell: ({ row: { original: album } }) => <>{formatDate(album.releaseDate)}</>,
        }),
        column.display({
          id: "actions",
          enableResizing: false,
          header: () => <TableActionsHeader />,
          size: desktop ? 72 : 56,
          minSize: 56,
          meta: { align: "end", label: "관리", className: "md:pr-5!" },
          cell: ({ row: { original: album } }) =>
            canManage && (
              <TableRowActions label={album.name}>
                <TableEditAction href={albumEditHref(album.id, returnTo)} />
                <TableDeleteAction onClick={() => onDelete(album)} />
              </TableRowActions>
            ),
        }),
      ]),
    [canManage, desktop, returnTo, onDelete],
  );
  const table = useAppTable({
    columns,
    data: albums,
    state: {
      columnVisibility: desktop ? settings.visibility : { slug: false, releaseDate: false },
      globalFilter: search,
      ...(sorting ? { sorting } : {}),
      ...(pagination ? { pagination } : {}),
    },
    globalFilterFn: albumSearchFilter,
    getColumnCanGlobalFilter: (column) => column.id === "name",
    ...(onSortingChange ? { onSortingChange } : {}),
    ...(onPaginationChange ? { onPaginationChange } : {}),
    autoResetPageIndex: !pagination,
    enableRowSelection: false,
    getRowId: (row) => String(row.id),
    initialState: { pagination: { pageIndex: 0, pageSize: 10 } },
  });
  useListPosition("album-", table.getSortedRowModel().rows, pagination, onPageOverflow);
  return (
    <DataTable.Root table={table} components={dataTableComponents}>
      <div className="min-w-0 space-y-4">
        <ListResults
          title="앨범"
          count={table.getFilteredRowModel().rows.length}
          onRefresh={onRefresh}
          refreshing={refreshing}
          actions={
            <>
              <TableSort
                label="앨범 정렬"
                columns={sortColumns}
                sorting={table.state.sorting}
                onSortingChange={table.setSorting}
              />
              <TableSettings settings={settings} columns={optionalColumns} />
            </>
          }
        />
        <AppDataTable
          caption="앨범 관리 목록"
          fillWidth="name"
          density={settings.density}
          className="max-md:[&_td]:px-2 max-md:[&_td]:py-1 max-md:[&_th]:px-2"
        >
          <DataTable.Header />
          <DataTable.Body
            emptyState={<>{hasFilter ? "검색 결과가 없습니다." : "등록된 앨범이 없습니다."}</>}
          />
        </AppDataTable>
        <DataTable.Pagination label="앨범 목록 페이지" pageSizes={[...listPageSizes]} />
      </div>
    </DataTable.Root>
  );
}
