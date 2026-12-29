"use client";

import type { ReactNode } from "react";
import { CheckCircle2, ExternalLink, Loader2, Save, Upload } from "lucide-react";

import { adminLinks, adminPaths } from "@/shared/config/admin-routes";
import { useFormLeaveConfirmation } from "@/shared/model/use-form-leave-confirmation";
import { Button } from "@/shared/ui/button";
import { EditFormLayout, focusRecovery } from "@/shared/ui/edit-form-layout";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";
import { Switch } from "@/shared/ui/switch";
import { UnsavedChangesDialog } from "@/shared/ui/unsaved-changes-dialog";

import { type AlbumFormOptions, useAlbumForm } from "../model/use-album-form";

export function AlbumForm({
  onCancel,
  submissionNotice,
  canSubmit = true,
  onSaved,
  ...options
}: AlbumFormOptions & {
  onCancel: () => void;
  submissionNotice?: ReactNode;
}) {
  const editor = useAlbumForm({
    ...options,
    canSubmit,
    onSaved: () => {
      leave.release();
      onSaved();
    },
  });
  const { form, handleSubmit, phase, canEdit, isBusy, isSaved, resume } = editor;
  const { album } = options;
  const dirty = form.formState.isDirty && !isSaved;
  const leave = useFormLeaveConfirmation(dirty, isBusy);
  const saveUnknown = phase === "save-unknown";
  return (
    <>
      <Form {...form}>
        <form onSubmit={form.handleSubmit(handleSubmit)}>
          <EditFormLayout
            title={album?.name ?? "앨범 추가"}
            subtitle={album ? "앨범 정보 수정" : "새 앨범의 정보와 이미지를 등록합니다."}
            dirty={dirty && !saveUnknown}
            busy={isBusy}
            actions={
              isSaved ? (
                <Button type="button" className="h-10" onClick={onSaved}>
                  앨범 목록으로
                </Button>
              ) : (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10"
                    disabled={isBusy}
                    onClick={() => leave.requestLeave(onCancel)}
                  >
                    취소
                  </Button>
                  <Button
                    type="submit"
                    variant={album ? "default" : "q"}
                    className="h-10"
                    disabled={!canEdit}
                  >
                    {phase === "saving" ? (
                      <Loader2 aria-hidden className="motion-safe:animate-spin" />
                    ) : (
                      <Save aria-hidden />
                    )}
                    {phase === "saving" ? "저장 중" : album ? "저장" : "추가"}
                  </Button>
                </>
              )
            }
          >
            {submissionNotice}
            {phase === "refresh-failed" && (
              <div
                ref={focusRecovery}
                tabIndex={-1}
                role="alert"
                className="rounded-md border p-4 text-sm leading-6"
              >
                <p className="font-semibold">앨범을 저장했지만 관련 목록을 갱신하지 못했습니다.</p>
                앨범 목록으로 돌아가 저장된 내용을 확인하세요.
              </div>
            )}
            {saveUnknown && (
              <div
                ref={focusRecovery}
                tabIndex={-1}
                role="alert"
                className="space-y-2 rounded-md border p-4 text-sm"
              >
                <p className="font-semibold">앨범 저장 결과를 확인할 수 없습니다.</p>
                <p>
                  다시 저장하기 전에 새 탭에서{" "}
                  {album ? "저장된 앨범 정보" : "목록의 앨범 이름과 Slug"}를 확인하세요. 이미
                  반영됐다면 새 탭에서 작업을 이어 가세요.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button asChild className="h-10">
                    <a
                      target="_blank"
                      rel="noopener noreferrer"
                      href={album ? adminLinks.albumEdit(album.id) : adminPaths.albumList}
                    >
                      새 탭에서 앨범 확인 <ExternalLink aria-hidden />
                    </a>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10"
                    disabled={!canSubmit}
                    onClick={resume}
                  >
                    미반영 확인 후 계속 편집
                  </Button>
                </div>
              </div>
            )}
            {form.formState.errors.root?.server?.message && (
              <p
                ref={focusRecovery}
                tabIndex={-1}
                role="alert"
                className="text-destructive text-sm"
              >
                {form.formState.errors.root.server.message}
              </p>
            )}
            <fieldset disabled={isBusy || isSaved || saveUnknown || !canSubmit} className="min-w-0">
              <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)] lg:gap-8">
                <div className="min-w-0 space-y-6">
                  <AlbumBasics control={form.control} />
                  <AlbumImageField editor={editor} />
                </div>
                <div className="min-w-0 space-y-6 border-t pt-6 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
                  <section aria-labelledby="album-form-display" className="space-y-4">
                    <h2 id="album-form-display" className="text-base font-semibold">
                      표시 설정
                    </h2>

                    <FormField
                      control={form.control}
                      name="isVisible"
                      render={({ field }) => (
                        <FormItem className="flex items-center justify-between gap-4">
                          <div>
                            <FormLabel className="cursor-pointer">사용자 노출</FormLabel>
                            <FormDescription className="mt-1 leading-6">
                              끄면 사용자 화면에서 앨범을 숨깁니다.
                            </FormDescription>
                            <FormMessage />
                          </div>
                          <FormControl>
                            <Switch
                              ref={field.ref}
                              checked={field.value}
                              onCheckedChange={field.onChange}
                            />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                  </section>
                  <section aria-labelledby="album-form-scope" className="space-y-3 border-t pt-6">
                    <h2 id="album-form-scope" className="text-base font-semibold">
                      저장 범위
                    </h2>
                    <p className="text-sm leading-6">
                      앨범 정보, 이미지 URL과 표시 설정을 함께 저장합니다.
                    </p>
                    <p className="text-muted-foreground text-sm leading-6">
                      파일을 업로드해도 앨범을 저장하기 전까지는 표지가 변경되지 않습니다.
                    </p>
                  </section>
                </div>
              </div>
            </fieldset>
          </EditFormLayout>
        </form>
      </Form>
      <UnsavedChangesDialog open={leave.open} onStay={leave.stay} onLeave={leave.leave} />
    </>
  );
}

type AlbumEditor = ReturnType<typeof useAlbumForm>;

function AlbumBasics({ control }: { control: AlbumEditor["form"]["control"] }) {
  return (
    <section aria-labelledby="album-form-basics" className="space-y-4">
      <h2 id="album-form-basics" className="text-base font-semibold">
        앨범 정보
      </h2>
      <FormField
        control={control}
        name="name"
        render={({ field }) => (
          <FormItem>
            <FormLabel>앨범 이름</FormLabel>
            <FormControl>
              <Input className="h-11" placeholder="예: 1st EP [MANITO]" {...field} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />

      <FormField
        control={control}
        name="slug"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Slug</FormLabel>
            <FormControl>
              <Input className="h-11" placeholder="예: ep1-manito" {...field} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          control={control}
          name="color"
          render={({ field }) => (
            <FormItem>
              <FormLabel>대표 색상</FormLabel>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="대표 색상 선택"
                  value={field.value}
                  onChange={field.onChange}
                  className="h-11 w-11 shrink-0 cursor-pointer rounded border-0"
                />
                <FormControl>
                  <Input {...field} className="h-11 flex-1" />
                </FormControl>
              </div>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={control}
          name="releaseDate"
          render={({ field }) => (
            <FormItem>
              <FormLabel>발매일</FormLabel>
              <FormControl>
                <Input type="date" className="h-11 dark:scheme-dark" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>
    </section>
  );
}

function AlbumImageField({ editor }: { editor: AlbumEditor }) {
  const {
    form,
    uploadImage,
    fileInputRef,
    phase,
    uploadIssue,
    uploadedUrl,
    canEdit,
    isSaved,
    resume,
  } = editor;
  const uploadUnknown = phase === "upload-unknown";
  const saveUnknown = phase === "save-unknown";
  return (
    <section aria-labelledby="album-form-image" className="space-y-4 border-t pt-6">
      <h2 id="album-form-image" className="text-base font-semibold">
        앨범 이미지
      </h2>
      <FormField
        control={form.control}
        name="imgUrl"
        render={({ field }) => (
          <FormItem>
            <FormLabel>이미지 URL</FormLabel>
            <div className="flex gap-2">
              <FormControl>
                <Input
                  className="h-11 flex-1"
                  placeholder="https://"
                  {...field}
                  disabled={uploadUnknown}
                />
              </FormControl>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/avif,image/jpeg,image/png,image/webp"
                onChange={uploadImage}
                className="hidden"
              />
              <Button
                type="button"
                variant="outline"
                className="h-11"
                disabled={!canEdit}
                aria-label="앨범 이미지 업로드"
                onClick={() => fileInputRef.current?.click()}
              >
                {phase === "uploading" ? (
                  <Loader2 aria-hidden className="motion-safe:animate-spin" />
                ) : (
                  <Upload aria-hidden />
                )}
                {phase === "uploading" ? "업로드 중" : "파일 선택"}
              </Button>
            </div>
            <FormMessage />
            {uploadUnknown ? (
              <div
                ref={focusRecovery}
                tabIndex={-1}
                role="alert"
                className="space-y-2 text-sm leading-6"
              >
                <p className="text-destructive font-medium">
                  {uploadIssue || "업로드 결과를 확인할 수 없습니다."}
                </p>
                <p>
                  이미지 URL은 변경되지 않았습니다. 일부 파일이 저장됐을 수 있으니 다시 올리기 전에
                  운영 담당자에게 자산 확인을 요청하세요.
                </p>
                <Button type="button" className="h-10" variant="outline" onClick={resume}>
                  {field.value ? "기존 URL 유지" : "계속 편집"}
                </Button>
              </div>
            ) : uploadedUrl && uploadedUrl === field.value && !isSaved ? (
              <FormDescription
                role="status"
                className="text-success flex items-start gap-2 leading-6"
              >
                <CheckCircle2 className="mt-1 size-4 shrink-0" aria-hidden />
                이미지 업로드를 완료했습니다.{" "}
                {saveUnknown
                  ? "앨범 저장 결과를 확인하세요."
                  : "이 URL로 앨범을 저장하면 표지에 반영됩니다."}
              </FormDescription>
            ) : (
              <FormDescription>
                이미지 주소를 입력하거나 파일을 선택해 업로드하세요.
              </FormDescription>
            )}
          </FormItem>
        )}
      />
    </section>
  );
}
