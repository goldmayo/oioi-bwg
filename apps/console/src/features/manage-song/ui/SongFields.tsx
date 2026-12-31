import { useFormContext } from "react-hook-form";

import type { AdminAlbumSummary } from "@/entities/album";

import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Switch } from "@/shared/ui/switch";

import type { SongEditSource } from "../lib/song-lyrics-impact";
import type { SongEditInput, SongEditValues } from "../model/schemas";

export function SongBasics({
  initialSong,
  albums,
}: {
  initialSong?: SongEditSource;
  albums: AdminAlbumSummary[];
}) {
  const form = useFormContext<SongEditInput, unknown, SongEditValues>();
  const isEdit = !!initialSong;
  const hasImmutableSlug = isEdit && initialSong.slug !== null;
  return (
    <section className="space-y-5" aria-labelledby="song-form-basics">
      <h2 id="song-form-basics" className="text-base font-semibold">
        곡 정보
      </h2>
      <FormField
        control={form.control}
        name="title"
        render={({ field }) => (
          <FormItem>
            <FormLabel>곡 제목</FormLabel>
            <FormControl>
              <Input className="h-11" placeholder="예: 고민중독" {...field} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
        <FormField
          control={form.control}
          name="albumId"
          render={({ field }) => (
            <FormItem>
              <FormLabel>앨범</FormLabel>
              <Select
                value={field.value ? String(field.value) : ""}
                onValueChange={(v: string) => field.onChange(v)}
              >
                <FormControl>
                  <SelectTrigger className="h-11! w-full min-w-0">
                    <span className="truncate">
                      <SelectValue placeholder="앨범을 선택하세요" />
                    </span>
                  </SelectTrigger>
                </FormControl>
                <SelectContent className="max-w-[calc(100vw-2rem)] wrap-anywhere">
                  {albums.map((a) => (
                    <SelectItem key={a.id} value={String(a.id)}>
                      {a.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="order"
          render={({ field }) => (
            <FormItem>
              <FormLabel>정렬 순서</FormLabel>
              <FormControl>
                <Input
                  className="h-11"
                  type="number"
                  {...field}
                  onChange={(e) => field.onChange(Number(e.target.value))}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>
      <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
        <FormField
          control={form.control}
          name="youtubeId"
          render={({ field }) => (
            <FormItem>
              <FormLabel>YouTube ID</FormLabel>
              <FormControl>
                <Input
                  className="read-only:bg-muted h-11"
                  readOnly={!!initialSong?.guideWrite}
                  placeholder="예: dBWKUpJu2PA"
                  {...field}
                />
              </FormControl>
              {initialSong?.guideWrite && (
                <FormDescription>
                  이관한 응원법이 연결되어 YouTube ID를 변경할 수 없습니다.
                </FormDescription>
              )}
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="slug"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Slug</FormLabel>
              <FormControl>
                <Input
                  className="read-only:bg-muted h-11"
                  placeholder="예: worry-addiction"
                  readOnly={hasImmutableSlug}
                  aria-readonly={hasImmutableSlug}
                  {...field}
                />
              </FormControl>
              {isEdit && (
                <FormDescription>
                  {hasImmutableSlug
                    ? "한 번 지정한 slug는 변경할 수 없습니다."
                    : "비워두거나 최초 slug를 지정할 수 있습니다."}
                </FormDescription>
              )}
              <FormMessage />
            </FormItem>
          )}
        />
      </div>
    </section>
  );
}
export function SongDisplaySettings() {
  const form = useFormContext<SongEditInput, unknown, SongEditValues>();
  return (
    <section className="space-y-4" aria-labelledby="song-form-display">
      <h2 id="song-form-display" className="text-base font-semibold">
        표시 설정
      </h2>

      <FormField
        control={form.control}
        name="isTitle"
        render={({ field }) => (
          <FormItem className="flex items-center justify-between gap-4">
            <FormLabel className="cursor-pointer">타이틀곡</FormLabel>
            <FormControl>
              <Switch checked={field.value} onCheckedChange={field.onChange} />
            </FormControl>
          </FormItem>
        )}
      />

      {/* 화면 표시 설정 */}
      <FormField
        control={form.control}
        name="isVisible"
        render={({ field }) => (
          <FormItem className="flex items-center justify-between gap-4">
            <div>
              <FormLabel className="cursor-pointer">사용자 노출</FormLabel>
              <p className="text-muted-foreground text-sm leading-6">
                앨범 설정과 응원법 공개 상태도 사용자 노출에 영향을 줍니다.
              </p>
            </div>
            <FormControl>
              <Switch checked={field.value} onCheckedChange={field.onChange} />
            </FormControl>
          </FormItem>
        )}
      />
    </section>
  );
}
