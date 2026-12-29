"use client";

import type { ComponentProps } from "react";
import type {
  DataTableButtonProps,
  DataTableColumnMeta,
  DataTableComponents,
} from "@oioi-bwg/ui/data-table";
import { DataTable } from "@oioi-bwg/ui/data-table";
import {
  columnFilteringFeature,
  columnResizingFeature,
  columnSizingFeature,
  columnVisibilityFeature,
  createFilteredRowModel,
  createPaginatedRowModel,
  createSortedRowModel,
  createTableHook,
  globalFilteringFeature,
  metaHelper,
  rowPaginationFeature,
  rowSelectionFeature,
  rowSortingFeature,
  sortFn_basic,
  sortFn_text,
  tableFeatures,
} from "@tanstack/react-table";
import { GripVertical } from "lucide-react";

import { cn } from "../lib/utils";

import { Button } from "./button";

const rowHeight = {
  compact: "[--data-table-row-height:2.75rem]",
  balanced: "[--data-table-row-height:3.4375rem]",
  roomy: "[--data-table-row-height:4.125rem]",
};

/** 비어 있는 행의 예약 높이도 실제 셀과 같은 밀도를 사용한다. */
export function AppDataTable({
  className,
  density = "balanced",
  ...props
}: ComponentProps<typeof DataTable.Table> & { density?: keyof typeof rowHeight }) {
  return (
    <DataTable.Table
      fillWidth
      viewportClassName="md:max-h-[70dvh]"
      data-density={density}
      {...props}
      className={cn(
        "bg-control-surface table-fixed [&_th]:bg-muted [&_th]:text-muted-foreground [&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:px-3 [&_th]:text-[13px] [&_th_button]:text-[13px]",
        "[&_tbody_tr]:border-border/60 [&_tbody_tr]:motion-reduce:transition-none [&_tbody_tr[data-selected]]:bg-secondary [&_tbody_tr[data-selected]]:shadow-[inset_3px_0_var(--foreground)]",
        "[&_td]:h-(--data-table-row-height) [&_td]:overflow-hidden [&_td]:px-3 [&_td]:py-0 [&_td]:whitespace-nowrap",
        rowHeight[density],
        className,
      )}
    />
  );
}

function TableButton(props: DataTableButtonProps) {
  return <Button variant="ghost" {...props} />;
}

function ResizeHandleIcon() {
  return <GripVertical className="size-4" aria-hidden="true" />;
}

export const dataTableComponents = {
  Button: TableButton,
  ResizeHandleIcon,
} satisfies DataTableComponents;

// Console 목록의 선택이다. 공용 compound UI의 지원 기능을 제한하지 않는다.
const features = tableFeatures({
  columnFilteringFeature,
  globalFilteringFeature,
  rowSortingFeature,
  rowSelectionFeature,
  rowPaginationFeature,
  columnSizingFeature,
  columnResizingFeature,
  columnVisibilityFeature,
  filteredRowModel: createFilteredRowModel(),
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortFns: { text: sortFn_text, basic: sortFn_basic },
  columnMeta: metaHelper<DataTableColumnMeta>(),
});

export const { useAppTable, createAppColumnHelper } = createTableHook({
  features,
  defaultColumn: { sortFn: "text", sortDescFirst: false, minSize: 64, maxSize: 640 },
  columnResizeMode: "onChange",
});
