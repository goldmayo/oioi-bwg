"use client";

import { useRef, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { ChevronDown, ChevronLeft, ChevronRight, SlidersHorizontal, X } from "lucide-react";
import Image from "next/image";

import { useMediaQuery } from "@/shared/model/useMediaQuery";
import { Button } from "@/shared/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from "@/shared/ui/sheet";
import { Switch } from "@/shared/ui/switch";

import { albumDisplayName } from "../../_lib/album-display-name";
import {
  type ChantAlbum,
  type ChantFilter,
  type ChantSong,
  filterChants,
} from "../_lib/chant-filter";

import { AlbumPicker } from "./album-picker";

type Props = {
  albums: ChantAlbum[];
  songs: ChantSong[];
  query: string;
  value: ChantFilter;
  onChange: (value: ChantFilter) => void;
};

export function ChantFilters(props: Props) {
  const desktop = useMediaQuery("(min-width: 768px)");
  return desktop ? <DesktopFilters {...props} /> : <MobileFilters {...props} />;
}

function DesktopFilters({ albums, value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const selected = albums.find((album) => album.slug === value.album);
  return (
    <div className="mb-4 flex items-center gap-5">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className="h-11 max-w-80 justify-between gap-4 shadow-none"
          >
            <span className="truncate">
              {selected ? albumDisplayName(selected.name) : "전체 앨범"}
            </span>
            <ChevronDown aria-hidden="true" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          aria-label="앨범 선택"
          className="flex h-[min(520px,var(--radix-popover-content-available-height))] w-96 max-w-[calc(100vw-40px)] flex-col p-0"
        >
          <h2 className="px-5 pt-5 pb-4 text-base font-semibold">앨범 선택</h2>
          <AlbumPicker
            albums={albums}
            value={value.album}
            onSelect={(album) => {
              onChange({ ...value, album });
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
        타이틀곡만
        <Switch
          checked={value.title}
          onCheckedChange={(title) => onChange({ ...value, title })}
          className="data-[state=checked]:bg-foreground [&_[data-slot=switch-thumb]]:data-[state=checked]:bg-background"
        />
      </label>
    </div>
  );
}

function MobileFilters({ albums, songs, query, value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const albumButton = useRef<HTMLButtonElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const { control, reset, setValue, handleSubmit } = useForm<ChantFilter>({ defaultValues: value });
  const draft = useWatch({ control }) as ChantFilter;
  const selected = albums.find((album) => album.slug === draft.album);
  const count = filterChants(songs, query, draft).length;
  const returnToSummary = () => {
    setPicking(false);
    requestAnimationFrame(() => albumButton.current?.focus());
  };

  return (
    <div className="mb-4">
      <Sheet
        open={open}
        onOpenChange={(next) => {
          if (next) {
            reset(value);
            setPicking(false);
          }
          setOpen(next);
        }}
      >
        <SheetTrigger asChild>
          <Button type="button" variant="outline" className="h-11 gap-2 shadow-none">
            <SlidersHorizontal aria-hidden="true" />
            필터
            {(value.album || value.title) && (
              <span className="bg-foreground text-background flex size-5 items-center justify-center rounded-full text-xs">
                {Number(!!value.album) + Number(value.title)}
              </span>
            )}
          </Button>
        </SheetTrigger>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          aria-describedby={undefined}
          className="bg-card max-h-[85dvh] gap-0 rounded-t-2xl pt-2 pb-[max(16px,env(safe-area-inset-bottom))] motion-reduce:animate-none motion-reduce:transition-none"
          onEscapeKeyDown={(event) => {
            if (event.isComposing) {
              event.preventDefault();
              return;
            }
            if (picking) {
              event.preventDefault();
              returnToSummary();
            }
          }}
        >
          <div
            className="bg-muted-foreground/40 mx-auto mb-1 h-1 w-9 shrink-0 rounded-full"
            aria-hidden="true"
          />
          <header className="flex shrink-0 items-center gap-1 px-3 pt-1 pb-3">
            {picking && (
              <Button
                ref={backButton}
                type="button"
                variant="ghost"
                size="icon"
                aria-label="필터 요약으로 돌아가기"
                className="size-11"
                onClick={returnToSummary}
              >
                <ChevronLeft aria-hidden="true" />
              </Button>
            )}
            <SheetTitle className="min-w-0 flex-1 px-2 text-lg">
              {picking ? "앨범 선택" : "필터"}
            </SheetTitle>
            {!picking && (
              <Button
                type="button"
                variant="ghost"
                className="text-muted-foreground h-11"
                onClick={() => reset({ album: "", title: false })}
              >
                초기화
              </Button>
            )}
            <SheetClose asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="필터 닫기"
                className="size-11"
              >
                <X aria-hidden="true" />
              </Button>
            </SheetClose>
          </header>
          {picking ? (
            <div className="flex h-[min(560px,calc(85dvh-100px))] min-h-0 flex-col">
              <AlbumPicker
                albums={albums}
                value={draft.album}
                onSelect={(album) => {
                  setValue("album", album);
                  returnToSummary();
                }}
              />
            </div>
          ) : (
            <form
              onSubmit={handleSubmit((next) => {
                onChange(next);
                setOpen(false);
              })}
              className="flex min-h-0 flex-col overflow-y-auto px-5"
            >
              <Button
                ref={albumButton}
                type="button"
                variant="ghost"
                aria-label={`앨범 ${selected ? albumDisplayName(selected.name) : "전체"}`}
                className="h-auto min-h-16 w-full justify-between gap-4 px-0 text-base"
                onClick={() => {
                  setPicking(true);
                  requestAnimationFrame(() => backButton.current?.focus());
                }}
              >
                <span className="shrink-0">앨범</span>
                <span className="text-muted-foreground flex min-w-0 items-center gap-2">
                  {selected && (
                    <Image
                      src={selected.cover}
                      alt=""
                      width={24}
                      height={24}
                      className="size-6 shrink-0 rounded-sm object-cover"
                    />
                  )}
                  <span className="truncate">
                    {selected ? albumDisplayName(selected.name) : "전체"}
                  </span>
                  <ChevronRight aria-hidden="true" />
                </span>
              </Button>
              <Controller
                name="title"
                control={control}
                render={({ field }) => (
                  <label className="flex min-h-16 cursor-pointer items-center justify-between gap-4 border-t text-base">
                    타이틀곡만
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                      className="data-[state=checked]:bg-foreground [&_[data-slot=switch-thumb]]:data-[state=checked]:bg-background"
                    />
                  </label>
                )}
              />
              <Button
                type="submit"
                className="bg-foreground text-background hover:bg-foreground/90 active:bg-foreground/80 mt-4 h-12 w-full rounded-lg font-semibold"
              >
                {count}곡 보기
              </Button>
            </form>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
