"use client";

import { type ReactNode, useRef, useState } from "react";
import { useWatch } from "react-hook-form";
import { Disc3, Loader2, Save, TriangleAlert } from "lucide-react";

import type { AdminAlbumSummary } from "@/entities/album";
import type { AdminSongSummary } from "@/entities/song";

import { adminLinks, adminPaths } from "@/shared/config/admin-routes";
import { useFormLeaveConfirmation } from "@/shared/model/use-form-leave-confirmation";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { EditFormLayout, focusRecovery } from "@/shared/ui/edit-form-layout";
import { Form, FormField, FormItem, FormLabel } from "@/shared/ui/form";
import { UnsavedChangesDialog } from "@/shared/ui/unsaved-changes-dialog";

import { type SongEditSource, songLyricsImpact } from "../lib/song-lyrics-impact";
import type { SongEditValues } from "../model/schemas";
import { useSongForm } from "../model/use-song-form";

import { LrcUploader } from "./LrcUploader";
import { SongBasics, SongDisplaySettings } from "./SongFields";

interface SongFormProps {
  canSubmit?: boolean;
  submissionNotice?: ReactNode;
  guideSummary?: ReactNode;
  onCancel: () => void;
  onSaved: () => void;
  /** 앨범 목록 (select 옵션용) */
  albums: AdminAlbumSummary[];
  /** 편집 시 기존 곡 데이터 */
  song?: SongEditSource;
  onSubmit: (values: SongEditValues, guideWrite?: AdminSongSummary["guideWrite"]) => Promise<void>;
}

export function SongForm({
  canSubmit = true,
  submissionNotice,
  guideSummary,
  onCancel,
  onSaved,
  albums,
  song,
  onSubmit,
}: SongFormProps) {
  const {
    form,
    handleSubmit,
    initialSong,
    unknownOutcome,
    acknowledgeOutcome,
    isEdit,
    isSubmitting,
    lrcError,
    clearLrcError,
  } = useSongForm({
    song,
    canSubmit,
    onSubmit,
    onSaved: () => {
      leave.release();
      onSaved();
    },
  });

  const leave = useFormLeaveConfirmation(form.formState.isDirty, isSubmitting);
  const lrc = useWatch({ control: form.control, name: "lrcText" });
  const impact = initialSong && lrc?.trim() ? songLyricsImpact(initialSong) : null;
  const [review, setReview] = useState<SongEditValues | null>(null);
  const [reading, setReading] = useState(false);
  const cover = albums.find((album) => album.id === initialSong?.albumId)?.imgUrl;
  const checkHref = initialSong ? adminLinks.songGuides(initialSong.id) : adminPaths.songList;
  const disabled = isSubmitting || !canSubmit || reading || unknownOutcome || !!impact?.blocked;
  const actions = (
    <>
      <Button
        type="button"
        variant="outline"
        className="h-10"
        disabled={isSubmitting}
        onClick={() => leave.requestLeave(onCancel)}
      >
        취소
      </Button>
      <Button type="submit" variant={isEdit ? "default" : "q"} className="h-10" disabled={disabled}>
        {isSubmitting ? (
          <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
        ) : (
          <Save />
        )}
        {impact && !impact.blocked ? "저장 전 확인" : isEdit ? "저장" : "추가"}
      </Button>
    </>
  );
  const errorMessage = form.formState.errors.root?.server?.message;
  return (
    <>
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit((values) => {
            if (disabled || review) return;
            if (initialSong && values.lrcText?.trim()) setReview(values);
            else return handleSubmit(values);
          })}
        >
          <EditFormLayout
            title={initialSong?.title ?? "곡 추가"}
            subtitle={
              initialSong
                ? `곡 정보 수정 · ${initialSong.album.name} · ${String(initialSong.order).padStart(2, "0")}`
                : "새 곡의 정보와 LRC 가사 파일을 등록합니다."
            }
            dirty={form.formState.isDirty && !unknownOutcome}
            busy={isSubmitting}
            actions={actions}
            thumbnail={
              initialSong && (
                <span
                  aria-hidden
                  className="bg-muted text-muted-foreground relative grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg sm:size-16"
                >
                  <Disc3 />
                  {cover?.startsWith("https://") && (
                    // oxlint-disable-next-line nextjs/no-img-element -- 관리 표지는 CDN 원본에서 불러온다.
                    <img
                      key={cover}
                      src={cover}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 size-full object-cover"
                      onError={(e) => {
                        e.currentTarget.hidden = true;
                      }}
                    />
                  )}
                </span>
              )
            }
          >
            {submissionNotice}
            {unknownOutcome && (
              <div
                ref={focusRecovery}
                tabIndex={-1}
                role="alert"
                className="space-y-3 rounded-lg border p-4 text-sm"
              >
                <p>
                  저장 결과를 확인하지 못했습니다. 새 탭에서{" "}
                  {initialSong ? "곡 정보와 응원법" : "곡 목록"}을 확인한 뒤 반영되지 않은 경우에만
                  다시 저장하세요.
                </p>
                {canSubmit && (
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" asChild>
                      <a href={checkHref} target="_blank" rel="noopener noreferrer">
                        새 탭에서 확인
                      </a>
                    </Button>
                    <Button type="button" variant="outline" onClick={acknowledgeOutcome}>
                      미반영 확인 후 편집 계속
                    </Button>
                  </div>
                )}
              </div>
            )}
            {errorMessage && (
              <div
                ref={focusRecovery}
                tabIndex={-1}
                role="alert"
                className="text-destructive space-y-2 text-sm"
              >
                <p>{errorMessage}</p>
                {canSubmit && initialSong && (
                  <a
                    href={checkHref}
                    className="underline"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    새 탭에서 곡 정보와 응원법 확인
                  </a>
                )}
              </div>
            )}
            <fieldset
              disabled={isSubmitting || unknownOutcome || !canSubmit}
              className={
                isEdit
                  ? "grid min-w-0 gap-7 lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]"
                  : "min-w-0 space-y-8"
              }
            >
              <div className="min-w-0 space-y-6">
                <SongBasics initialSong={initialSong} albums={albums} />
                <section className="space-y-4 border-t pt-5" aria-labelledby="song-form-lyrics">
                  <h2 id="song-form-lyrics" className="text-base font-semibold">
                    가사 파일
                  </h2>
                  {/* LRC 업로드 */}
                  <FormField
                    control={form.control}
                    name="lrcText"
                    render={({ field, fieldState }) => (
                      <FormItem>
                        <FormLabel>
                          LRC 가사 파일{" "}
                          {isEdit && <span className="text-muted-foreground">(선택)</span>}
                        </FormLabel>
                        <LrcUploader
                          value={field.value}
                          disabled={isSubmitting || unknownOutcome || !canSubmit}
                          onReadingChange={setReading}
                          onLrcParsed={(text) => {
                            field.onChange(text);
                            clearLrcError();
                          }}
                          error={lrcError || fieldState.error?.message}
                        />
                      </FormItem>
                    )}
                  />

                  {impact && (
                    <div
                      ref={focusRecovery}
                      tabIndex={-1}
                      role="status"
                      className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100"
                    >
                      <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                      <div className="space-y-2">
                        <p className="font-semibold">{impact.title}</p>
                        <p>{impact.description}</p>
                        {!impact.blocked && (
                          <Button
                            type="submit"
                            disabled={disabled}
                            variant="outline"
                            className="text-foreground"
                          >
                            변경 내용 확인
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                </section>
              </div>
              <aside className={isEdit ? "min-w-0 space-y-6 lg:border-l lg:pl-7" : "space-y-6"}>
                <SongDisplaySettings />
                {guideSummary}
                {isEdit && (
                  <section className="space-y-2 border-t pt-5 text-sm">
                    <h2 className="text-base font-semibold">저장 범위</h2>
                    <p>{impact?.scope ?? "곡 정보만 저장합니다."}</p>
                    <p className="text-muted-foreground">
                      {impact
                        ? "기존 가사를 유지하려면 파일을 제거하세요."
                        : "가사 파일을 선택하지 않으면 기존 가사를 유지합니다."}
                    </p>
                  </section>
                )}
              </aside>
            </fieldset>
          </EditFormLayout>
        </form>
      </Form>
      {impact && (
        <SongLyricsReview
          impact={impact}
          review={canSubmit ? review : null}
          disabled={disabled}
          close={() => setReview(null)}
          submit={handleSubmit}
        />
      )}
      <UnsavedChangesDialog open={leave.open} onStay={leave.stay} onLeave={leave.leave} />
    </>
  );
}
function SongLyricsReview({
  impact,
  review,
  disabled,
  close,
  submit,
}: {
  impact: ReturnType<typeof songLyricsImpact>;
  review: SongEditValues | null;
  disabled: boolean;
  close: () => void;
  submit: (values: SongEditValues) => Promise<void>;
}) {
  const opener = useRef<HTMLElement | null>(null);
  return (
    <Dialog
      open={!!review}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent
        className="max-h-[90dvh] overflow-y-auto motion-reduce:animate-none"
        onOpenAutoFocus={() => {
          opener.current =
            document.activeElement instanceof HTMLElement ? document.activeElement : null;
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          opener.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{impact.title}</DialogTitle>
          <DialogDescription className="wrap-anywhere">
            {review?.title} · {impact.scope}
          </DialogDescription>
        </DialogHeader>
        <p className="text-sm">{impact.description}</p>
        <p className="text-muted-foreground text-sm">
          LRC의 행별 시간과 가사로 교체합니다. 교체되는 가사의 응원·메아리 표시와 세부 타이밍은
          유지되지 않습니다.
        </p>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => close()}>
            계속 편집
          </Button>
          <Button
            type="button"
            disabled={disabled}
            onClick={() => {
              if (!review || disabled) return;
              close();
              void submit(review);
            }}
          >
            가사 교체 및 저장
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
