"use client";

import type { ReactNode } from "react";
import GridLayout, { type Layout, useContainerWidth } from "react-grid-layout";

import {
  dashboardGrid,
  type DashboardLayout,
  dashboardMaxWidgetRows,
  minimumWidgetSize,
  widgetHeight,
} from "../_model/dashboard-layout";

import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";

const dragConfig = { handle: "[data-widget-grip]", bounded: true };

export function DashboardGridEditor({
  layout,
  onChange,
  children,
}: {
  layout: DashboardLayout["desktop"];
  onChange: (layout: Layout) => void;
  children: ReactNode;
}) {
  const { width, containerRef, mounted } = useContainerWidth();
  const grid = layout.map((item) => ({
    ...item,
    ...minimumWidgetSize(item.i),
    maxH: dashboardMaxWidgetRows,
  }));

  return (
    <div
      ref={containerRef}
      className="min-w-0"
      style={{ minHeight: widgetHeight(Math.max(...grid.map(({ y, h }) => y + h))) }}
    >
      {mounted && width > 0 && (
        <GridLayout
          width={width}
          layout={grid}
          gridConfig={dashboardGrid}
          dragConfig={dragConfig}
          onDragStop={onChange}
          onResizeStop={onChange}
          className="[&_.react-grid-placeholder]:bg-chart-1! [&_.react-resizable-handle]:after:border-foreground/60! motion-reduce:transition-none! motion-reduce:[&_.react-grid-item]:transition-none! [&_.react-grid-placeholder]:rounded-xl [&_.react-resizable-handle]:size-6! [&_.react-resizable-handle]:bg-none! [&_.react-resizable-handle]:opacity-100! [&_.react-resizable-handle]:after:right-1.5! [&_.react-resizable-handle]:after:bottom-1.5! [&_.react-resizable-handle]:after:size-2!"
        >
          {children}
        </GridLayout>
      )}
    </div>
  );
}
