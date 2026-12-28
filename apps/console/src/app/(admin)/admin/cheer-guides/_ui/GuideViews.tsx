"use client";

import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { Bookmark, BookmarkPlus, Check, ChevronDown, Trash2 } from "lucide-react";

import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";

import { guideConditions, type GuideFilters, initialGuideFilters } from "../_lib/filter-guides";

type View = { name: string; filters: GuideFilters };
type Panel = "list" | "save" | View | null;
const all: View = { name: "전체 보기", filters: initialGuideFilters };

function same(a: GuideFilters, b: GuideFilters) {
  return (
    a.mode === b.mode &&
    a.publication === b.publication &&
    a.source === b.source &&
    a.search === b.search
  );
}

function describe(f: GuideFilters) {
  return [f.search, ...guideConditions(f).map((c) => c.label)].filter(Boolean).join(" · ");
}

// 화면을 벗어나면 폐기한다. URL에 있는 페이지와 선택 ID는 저장 대상이 아니다.
export function useGuideViews(filters: GuideFilters) {
  const [saved, setSaved] = useState<View[]>([]);
  const [panel, setPanel] = useState<Panel>(null);
  const active = saved.find((v) => same(filters, v.filters));
  return { saved, setSaved, active, panel, setPanel };
}
type Views = ReturnType<typeof useGuideViews>;

export function SaveViewButton({ views }: { views: Views }) {
  if (views.active) return null;
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="text-xs"
      onClick={() => views.setPanel("save")}
    >
      <BookmarkPlus aria-hidden />
      보기 저장
    </Button>
  );
}

function SaveViewForm({ filters, views }: { filters: GuideFilters; views: Views }) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<{ name: string; includeSearch: boolean }>({
    defaultValues: { name: "", includeSearch: false },
  });
  return (
    <form
      className="space-y-4"
      onSubmit={handleSubmit(({ name, includeSearch }) => {
        const label = name.trim();
        if (!label || ["내 보기", all.name, ...views.saved.map((v) => v.name)].includes(label)) {
          setError(
            "name",
            { message: label ? "이미 사용 중인 이름입니다." : "보기 이름을 입력해 주세요." },
            { shouldFocus: true },
          );
          return;
        }
        const next = { ...filters, search: includeSearch ? filters.search.trim() : "" };
        if (same(next, initialGuideFilters) || views.saved.some((v) => same(v.filters, next))) {
          setError("root", {
            message: same(next, initialGuideFilters)
              ? "저장할 조건을 선택해 주세요."
              : "같은 조건의 보기가 있습니다.",
          });
          return;
        }
        views.setSaved([...views.saved, { name: label, filters: next }]);
        views.setPanel(null);
      })}
    >
      <label className="grid gap-1.5 text-sm">
        보기 이름
        <Input
          {...register("name")}
          maxLength={30}
          placeholder="예) 공식 콘서트 응원법"
          autoComplete="off"
          aria-invalid={!!errors.name}
        />
      </label>
      {errors.name && (
        <p role="alert" className="text-destructive text-sm">
          {errors.name.message}
        </p>
      )}
      <div className="bg-muted space-y-2 rounded-md p-3 text-sm">
        {guideConditions(filters).map((c) => (
          <p key={c.key}>{c.label}</p>
        ))}
        {filters.search && (
          <label className="flex items-center gap-2 break-all">
            <input type="checkbox" {...register("includeSearch")} />
            검색어 포함 · {filters.search}
          </label>
        )}
      </div>
      {errors.root && (
        <p className="text-destructive text-sm" role="alert">
          {errors.root.message}
        </p>
      )}
      <DialogFooter className="flex-row justify-end">
        <Button type="button" variant="outline" onClick={() => views.setPanel(null)}>
          취소
        </Button>
        <Button type="submit">저장</Button>
      </DialogFooter>
    </form>
  );
}

export function GuideViews({
  views,
  filters,
  onApply,
}: {
  views: Views;
  filters: GuideFilters;
  onApply: (filters: GuideFilters) => void;
}) {
  const { panel, setPanel, saved, setSaved, active } = views;
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        type="button"
        variant={active ? "secondary" : "ghost"}
        ref={trigger}
        size="sm"
        className="max-w-28 gap-1 px-1.5 text-xs md:max-w-60 md:text-sm"
        aria-label={active ? "내 보기 · " + active.name : "내 보기"}
        aria-haspopup="dialog"
        onClick={() => setPanel("list")}
      >
        <Bookmark aria-hidden className="hidden md:block" />
        <span className="truncate">{active?.name ?? "내 보기"}</span>
        <ChevronDown aria-hidden />
      </Button>
      <Dialog
        open={panel !== null}
        onOpenChange={(open) => {
          if (!open) setPanel(null);
        }}
      >
        <DialogContent
          className="max-h-[90dvh] overflow-y-auto sm:max-w-md"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            trigger.current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {panel === "save"
                ? "보기 저장"
                : panel === "list"
                  ? "내 보기"
                  : "저장한 보기를 삭제할까요?"}
            </DialogTitle>
            <DialogDescription className="break-all">
              {typeof panel === "object" && panel
                ? "‘" + panel.name + "’ 보기만 삭제합니다. 현재 조건과 응원법은 유지됩니다."
                : "필터만 저장합니다. 새로고침하거나 목록을 벗어나면 저장한 보기가 사라집니다."}
            </DialogDescription>
          </DialogHeader>
          {panel === "save" && <SaveViewForm filters={filters} views={views} />}
          {panel === "list" && (
            <>
              <ul className="divide-y">
                {[all, ...saved].map((v) => (
                  <li className="flex items-center gap-1 py-1" key={v.name}>
                    <Button
                      type="button"
                      className="h-auto min-w-0 flex-1 justify-start px-2 text-left whitespace-normal"
                      variant="ghost"
                      onClick={() => {
                        onApply(v.filters);
                        setPanel(null);
                      }}
                    >
                      <span className="min-w-0 grow break-all">
                        {v.name}
                        <span className="text-muted-foreground mt-1 block text-xs">
                          {describe(v.filters) || "모든 필터 해제"}
                        </span>
                      </span>
                      {same(filters, v.filters) && <Check aria-label="적용 중" />}
                    </Button>
                    {v !== all && (
                      <Button
                        variant="ghost"
                        size="icon"
                        type="button"
                        aria-label={v.name + " 보기 삭제"}
                        onClick={() => setPanel(v)}
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
              <DialogFooter className="flex-row justify-end">
                <Button type="button" variant="outline" onClick={() => setPanel(null)}>
                  닫기
                </Button>
                <Button
                  type="button"
                  disabled={!describe(filters) || !!active}
                  onClick={() => setPanel("save")}
                >
                  현재 필터 저장
                </Button>
              </DialogFooter>
            </>
          )}
          {panel && typeof panel === "object" && (
            <DialogFooter className="flex-row justify-end">
              <Button variant="outline" type="button" onClick={() => setPanel("list")}>
                취소
              </Button>
              <Button
                variant="destructive"
                type="button"
                onClick={() => {
                  setSaved(saved.filter((v) => v !== panel));
                  setPanel(null);
                }}
              >
                보기 삭제
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
