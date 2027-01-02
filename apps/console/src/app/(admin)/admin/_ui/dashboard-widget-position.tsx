"use client";

import { useState } from "react";
import {
  bottom,
  cloneLayout,
  type Layout,
  moveElement,
  verticalCompactor,
} from "react-grid-layout/core";
import { useForm } from "react-hook-form";

import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";

import {
  dashboardGrid,
  type DashboardLayout,
  dashboardMaxWidgetRows,
  minimumWidgetSize,
  widgetLabels,
} from "../_model/dashboard-layout";

type Desktop = DashboardLayout["desktop"];
type Position = { column: number; row: number; width: number; height: number };

type PositionProps = {
  items: Desktop;
  item: Desktop[number];
  onChange: (next: Layout) => void;
};

function PositionForm({ items, item, onChange, onClose }: PositionProps & { onClose: () => void }) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<Position>({
    defaultValues: { column: item.x + 1, row: item.y + 1, width: item.w, height: item.h },
  });
  const { minW, minH } = minimumWidgetSize(item.i);
  const fields = [
    ["column", "시작 열", 1, dashboardGrid.cols - minW + 1],
    ["row", "시작 행", 1, bottom(items) + 1],
    ["width", "너비", minW, dashboardGrid.cols],
    ["height", "높이", minH, dashboardMaxWidgetRows],
  ] as const;

  const apply = handleSubmit(({ column, row, width, height }) => {
    const x = column - 1;
    const y = row - 1;
    if (x + width > dashboardGrid.cols) {
      setError(
        "width",
        { message: `선택한 열에서는 너비를 ${dashboardGrid.cols - x}칸까지 설정할 수 있습니다.` },
        { shouldFocus: true },
      );
      return;
    }
    if (item.x !== x || item.y !== y || item.w !== width || item.h !== height) {
      // 드래그와 같은 충돌 처리와 빈 행 정리를 사용하되, 현재 초안은 직접 바꾸지 않는다.
      const grid = cloneLayout(items);
      const target = grid.find(({ i }) => i === item.i)!;
      target.w = width;
      target.h = height;
      const moved = moveElement(grid, target, x, y, true, false, "vertical", dashboardGrid.cols);
      onChange(verticalCompactor.compact(moved, dashboardGrid.cols));
    }
    onClose();
  });

  return (
    <form className="space-y-4" onSubmit={apply}>
      <div className="grid grid-cols-2 gap-4">
        {fields.map(([key, label, min, max]) => (
          <label key={key} className="space-y-2 text-sm font-medium">
            <span>{label}</span>
            <Input
              type="number"
              min={min}
              max={max}
              step={1}
              required
              aria-invalid={!!errors[key]}
              aria-describedby={errors[key] ? "dashboard-position-error" : undefined}
              {...register(key, { valueAsNumber: true })}
            />
          </label>
        ))}
      </div>
      {errors.width && (
        <p id="dashboard-position-error" role="alert" className="text-destructive text-sm">
          {errors.width.message}
        </p>
      )}
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="outline" type="button">
            취소
          </Button>
        </DialogClose>
        <Button type="submit">미리보기에 적용</Button>
      </DialogFooter>
    </form>
  );
}

export function DashboardWidgetPosition(props: PositionProps) {
  const [open, setOpen] = useState(false);
  const { item } = props;
  const title = widgetLabels[item.i] + " 위치와 크기 조절";
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="h-9 px-2 text-xs tabular-nums"
          aria-label={title}
          title={title}
        >
          {item.w} × {item.h}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="break-keep">
            {dashboardGrid.cols}열 기준으로 칸 수를 입력하세요. 위젯이 겹치거나 빈 행이 생기면
            위치가 자동으로 조정됩니다.
          </DialogDescription>
        </DialogHeader>

        <PositionForm {...props} onClose={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
