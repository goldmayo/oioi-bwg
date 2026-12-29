"use client";

import { useState } from "react";
import type { OnChangeFn, SortingState } from "@tanstack/react-table";
import { ArrowUpDown, Settings2 } from "lucide-react";

import { Button } from "./button";
import { Checkbox } from "./checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";

const densities = [
  ["compact", "좁게"],
  ["balanced", "기본"],
  ["roomy", "넓게"],
] as const;
interface Settings {
  density: (typeof densities)[number][0];
  visibility: Record<string, boolean>;
}
const defaults: Settings = { density: "balanced", visibility: {} };

export function TableSort({
  columns,
  sorting,
  onSortingChange,
  label,
}: {
  columns: readonly { id: string; label: string }[];
  sorting: SortingState;
  onSortingChange: OnChangeFn<SortingState>;
  label: string;
}) {
  const first = sorting[0];
  const options = [
    { value: "default", label: "기본 순서", sort: [] },
    ...columns.flatMap((col) =>
      [false, true].map((desc) => ({
        value: col.id + (desc ? "-desc" : "-asc"),
        label: col.label + (desc ? " 내림차순" : " 오름차순"),
        sort: [{ id: col.id, desc }],
      })),
    ),
  ];
  const selected = options.find(
    (o) => o.sort[0]?.id === first?.id && o.sort[0]?.desc === first?.desc,
  );
  return (
    <Select
      value={selected?.value ?? "default"}
      onValueChange={(value) => onSortingChange(options.find((o) => o.value === value)?.sort ?? [])}
    >
      <SelectTrigger
        title={selected?.label}
        aria-label={label}
        className="size-10 justify-center border-0 bg-transparent shadow-none md:size-9 [&>svg:last-child]:hidden"
      >
        <ArrowUpDown aria-hidden />
        <span className="sr-only">
          <SelectValue />
        </span>
      </SelectTrigger>
      <SelectContent position="popper">
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function useTableSettings() {
  const [settings, setSettings] = useState(defaults);
  return { ...settings, setSettings };
}

export function TableSettings({
  settings,
  columns,
}: {
  settings: ReturnType<typeof useTableSettings>;
  columns: readonly { id: string; label: string }[];
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(defaults);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setDraft({ density: settings.density, visibility: settings.visibility });
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" type="button" size="sm" className="h-10 md:h-9">
          <Settings2 aria-hidden />표 설정
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>표 설정</DialogTitle>
          <DialogDescription>이 화면을 벗어나면 기본 설정으로 돌아갑니다.</DialogDescription>
        </DialogHeader>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">행 간격</legend>
          <div className="flex gap-1">
            {densities.map(([key, label]) => (
              <Button
                key={key}
                type="button"
                variant={draft.density === key ? "default" : "outline"}
                className="flex-1"
                aria-pressed={draft.density === key}
                onClick={() => setDraft({ ...draft, density: key })}
              >
                {label}
              </Button>
            ))}
          </div>
        </fieldset>
        {columns.length > 0 && (
          <fieldset>
            <legend className="mb-2 text-sm font-medium">표시할 항목</legend>
            <p className="text-muted-foreground mb-1 text-xs md:hidden">
              좁은 화면에서는 주요 정보를 한 열에 모아 표시합니다.
            </p>
            {columns.map(({ id, label }) => (
              <label key={id} className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
                <Checkbox
                  checked={draft.visibility[id] !== false}
                  onCheckedChange={(checked) =>
                    setDraft({
                      ...draft,
                      visibility: { ...draft.visibility, [id]: checked === true },
                    })
                  }
                />
                {label}
              </label>
            ))}
          </fieldset>
        )}
        <DialogFooter className="flex-row items-center">
          <Button
            type="button"
            variant="ghost"
            className="mr-auto"
            onClick={() => setDraft(defaults)}
          >
            초기화
          </Button>
          <DialogClose asChild>
            <Button type="button" variant="outline">
              취소
            </Button>
          </DialogClose>
          <Button
            type="button"
            onClick={() => {
              settings.setSettings(draft);
              setOpen(false);
            }}
          >
            적용
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
