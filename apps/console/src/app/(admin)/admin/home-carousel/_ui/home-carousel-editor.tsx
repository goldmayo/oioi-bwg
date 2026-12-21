"use client";

import { useRef, useState } from "react";
import { useWatch } from "react-hook-form";
import type { HomeCarouselImage } from "@oioi-bwg/contracts/home-carousel";
import { ImageCarousel } from "@oioi-bwg/ui/image-carousel";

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
import { Input } from "@/shared/ui/input";
import { UnsavedChangesDialog } from "@/shared/ui/unsaved-changes-dialog";

import { type CarouselAccess, useCarouselEditor } from "../_model/use-carousel-editor";

import { CarouselSlideEditor } from "./carousel-slide-editor";

function UploadedImageAddress({ image }: { image: HomeCarouselImage }) {
  const [message, setMessage] = useState("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(image.url);
      setMessage("이미지 주소를 복사했습니다.");
    } catch {
      setMessage("자동으로 복사할 수 없습니다. 아래 주소를 선택해 복사해 주세요.");
    }
  };
  return (
    <div className="space-y-2 text-sm">
      <p role="status">{message}</p>
      <label htmlFor="uploaded-image-url">
        업로드한 이미지 주소 ({image.width} × {image.height})
      </label>
      <div className="flex items-center gap-2">
        <Input
          id="uploaded-image-url"
          readOnly
          value={image.url}
          onFocus={(e) => e.currentTarget.select()}
        />
        <Button type="button" variant="outline" onClick={() => void copy()}>
          주소 복사
        </Button>
      </div>
    </div>
  );
}

function CarouselToolbar({
  access,
  editor,
}: {
  access: CarouselAccess;
  editor: ReturnType<typeof useCarouselEditor>;
}) {
  const { form, busy, base } = editor;
  const dirty = form.formState.isDirty;
  const publishDisabled = busy || dirty || editor.conflict || base.lockVersion === 0;
  return (
    <>
      <header className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">홈 이미지 관리</h1>
        <p className="text-muted-foreground mt-2 text-sm">
          {!access.canSaveDraft
            ? "저장된 초안과 현재 공개본을 조회할 수 있습니다."
            : access.canPublish
              ? "사용자 웹 첫 화면의 이미지를 관리합니다. 초안 저장 후 공개하면 반영됩니다."
              : "홈 이미지 초안을 편집할 수 있습니다. 공개와 전체 숨김은 슈퍼 관리자에게 요청해 주세요."}
        </p>
      </header>
      <div className="mb-6 flex flex-wrap items-center gap-3 border-b pb-5">
        <span className="mr-auto text-sm" role="status">
          현재 공개 {editor.data.publishedSlides.length}개 ·{" "}
          {dirty
            ? "저장하지 않은 변경 사항"
            : base.lockVersion === 0
              ? "아직 저장한 초안 없음"
              : "저장된 초안"}
          {editor.isFetching && <span className="text-muted-foreground ml-2">확인 중…</span>}
        </span>
        {access.canUnpublish && (
          <Button
            type="button"
            variant="outline"
            disabled={publishDisabled || editor.data.publishedSlides.length === 0}
            onClick={() => void editor.changePublication(false)}
          >
            전체 숨김
          </Button>
        )}
        {access.canPublish && (
          <Button
            type="button"
            variant="outline"
            disabled={publishDisabled}
            onClick={() => void editor.changePublication(true)}
          >
            저장된 초안 공개
          </Button>
        )}
        {access.canSaveDraft && (
          <Button
            type="submit"
            form="home-carousel-form"
            disabled={busy || !dirty || editor.conflict}
          >
            {busy ? "처리 중…" : "초안 저장"}
          </Button>
        )}
      </div>
    </>
  );
}

export function HomeCarouselEditor({
  access,
  onMutationError,
}: {
  access: CarouselAccess;
  onMutationError?: (reason: unknown) => void;
}) {
  const editor = useCarouselEditor(access, onMutationError);
  const { form, fields, busy } = editor;
  const items = useWatch({ control: form.control, name: "items" });
  const leave = useFormLeaveConfirmation(form.formState.isDirty, busy);
  const fileInput = useRef<HTMLInputElement>(null);
  const replacement = useRef<number | undefined>(undefined);
  const [preview, setPreview] = useState<"draft" | "public">("draft");
  const [mobile, setMobile] = useState(false);
  const [reloadOpen, setReloadOpen] = useState(false);
  // 같은 계정이 재인증하는 동안 초안은 보존하고 내용과 조작은 숨긴다.
  if (!access.canView) return null;
  const previewItems =
    preview === "public"
      ? editor.data.publishedSlides
      : items
          .filter((item) => item.isEnabled)
          .map((item, index) => ({
            ...item,
            id: item.id ?? `draft-${index}`,
            alt: item.alt || "이미지 설명을 입력해 주세요.",
            href: item.href || null,
          }));
  const chooseImage = (index?: number) => {
    replacement.current = index;
    fileInput.current?.click();
  };
  const dirty = form.formState.isDirty;
  return (
    <div className="max-w-7xl">
      <CarouselToolbar editor={editor} access={access} />
      {editor.error && (
        <p role="alert" className="text-destructive mb-4 text-sm">
          {editor.error}
        </p>
      )}
      {editor.notice && (
        <p role="status" className="mb-4 text-sm">
          {editor.notice}
        </p>
      )}
      {editor.conflict && (
        <div className="bg-muted mb-5 flex flex-wrap items-center gap-3 rounded-md border p-4">
          <p className="min-w-0 flex-1 text-sm">
            다른 관리자가 내용을 변경했습니다. 입력은 보존되어 있습니다. 최신 초안을 불러오면 현재
            입력이 바뀝니다.
          </p>
          <Button
            variant="outline"
            type="button"
            disabled={busy || editor.isFetching}
            onClick={() => (dirty ? setReloadOpen(true) : editor.loadLatest())}
          >
            최신 초안 불러오기
          </Button>
        </div>
      )}
      {access.canUploadImage && (
        <input
          ref={fileInput}
          type="file"
          accept="image/avif,image/jpeg,image/png,image/webp"
          aria-label="홈 이미지 파일"
          className="sr-only"
          tabIndex={-1}
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void editor.uploadImage(file, replacement.current);
          }}
        />
      )}
      {access.canUploadImage && !access.canReplaceDraftImage && (
        <section aria-label="이미지 업로드" className="mb-6 space-y-3 border-b pb-5">
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="outline" disabled={busy} onClick={() => chooseImage()}>
              {busy ? "업로드 중…" : "이미지 업로드"}
            </Button>
            <p className="text-muted-foreground text-sm">
              AVIF, JPEG, PNG, WebP · 개당 5MB 이하. 초안에 추가하지 않고 공개 주소를 받습니다.
            </p>
          </div>
          {editor.uploadedImage && (
            <UploadedImageAddress key={editor.uploadedImage.url} image={editor.uploadedImage} />
          )}
        </section>
      )}
      <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <form id="home-carousel-form" onSubmit={editor.saveDraft} className="min-w-0">
          <fieldset disabled={busy || !access.canSaveDraft} className="min-w-0">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">
                편집 초안{" "}
                <span className="text-muted-foreground text-sm font-normal">
                  {fields.fields.length} / 10
                </span>
              </h2>
              {access.canReplaceDraftImage && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={fields.fields.length >= 10 || busy}
                  onClick={() => chooseImage()}
                >
                  이미지 추가
                </Button>
              )}
            </div>
            {access.canReplaceDraftImage && (
              <p className="text-muted-foreground mb-4 text-xs leading-relaxed">
                AVIF, JPEG, PNG, WebP · 개당 5MB 이하. 이미지 전체가 보이도록 표시합니다. 새
                이미지는 공개에 포함되지 않습니다.
              </p>
            )}
            {fields.fields.length === 0 && (
              <div className="text-muted-foreground rounded-lg border border-dashed px-6 py-14 text-center text-sm">
                등록된 이미지가 없습니다.
                {access.canReplaceDraftImage && " 이미지 추가로 시작해 주세요."}
              </div>
            )}
            <div className="divide-y border-y">
              {fields.fields.map((field, index) => (
                <CarouselSlideEditor
                  key={field.formKey}
                  formKey={field.formKey}
                  form={form}
                  slide={items[index] ?? field}
                  index={index}
                  total={fields.fields.length}
                  move={fields.move}
                  remove={fields.remove}
                  readOnly={!access.canSaveDraft}
                  onReplace={access.canReplaceDraftImage ? () => chooseImage(index) : undefined}
                />
              ))}
            </div>
          </fieldset>
        </form>
        <aside aria-label="홈 이미지 미리보기" className="min-w-0 xl:sticky xl:top-20">
          <h2 className="mb-4 text-lg font-semibold">미리보기</h2>
          <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="미리보기 대상">
            <Button
              type="button"
              size="sm"
              variant={preview === "draft" ? "secondary" : "ghost"}
              aria-pressed={preview === "draft"}
              onClick={() => setPreview("draft")}
            >
              편집 미리보기
            </Button>
            <Button
              type="button"
              size="sm"
              variant={preview === "public" ? "secondary" : "ghost"}
              aria-pressed={preview === "public"}
              onClick={() => setPreview("public")}
            >
              현재 공개본
            </Button>
          </div>
          <div className="mb-4 flex gap-2" role="group" aria-label="미리보기 폭">
            <Button
              type="button"
              size="sm"
              variant={!mobile ? "secondary" : "ghost"}
              aria-pressed={!mobile}
              onClick={() => setMobile(false)}
            >
              데스크톱
            </Button>
            <Button
              type="button"
              size="sm"
              variant={mobile ? "secondary" : "ghost"}
              aria-pressed={mobile}
              onClick={() => setMobile(true)}
            >
              모바일
            </Button>
          </div>
          <div className="mx-auto" style={{ maxWidth: mobile ? 390 : undefined }}>
            {previewItems.length ? (
              <ImageCarousel items={previewItems} label="홈 이미지 미리보기" preview />
            ) : (
              <div className="text-muted-foreground rounded-lg border px-5 py-12 text-center text-sm">
                {preview === "public"
                  ? "공개된 이미지가 없습니다."
                  : "공개에 포함한 이미지가 여기에 표시됩니다."}
              </div>
            )}
          </div>
          <p className="text-muted-foreground mt-4 text-xs leading-relaxed">
            {preview === "draft"
              ? "공개에 포함한 이미지의 순서와 내용을 확인합니다." +
                (access.canSaveDraft ? " 저장 전 입력도 미리보기에 표시됩니다." : "")
              : "사용자 웹에 반영되는 마지막 공개본입니다."}{" "}
            미리보기에서는 링크 이동을 실행하지 않습니다.
          </p>
          {dirty && access.canPublish && (
            <p className="text-muted-foreground mt-3 text-xs">
              공개하려면 변경 사항을 먼저 초안에 저장해 주세요.
            </p>
          )}
        </aside>
      </div>
      <UnsavedChangesDialog open={leave.open} onStay={leave.stay} onLeave={leave.leave} />
      <Dialog open={reloadOpen} onOpenChange={setReloadOpen}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>최신 초안으로 바꿀까요?</DialogTitle>
            <DialogDescription>
              현재 입력은 사라지고 다른 관리자가 저장한 초안을 불러옵니다.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setReloadOpen(false)}>
              계속 편집
            </Button>
            <Button
              type="button"
              disabled={busy || editor.isFetching}
              onClick={() => {
                editor.loadLatest();
                setReloadOpen(false);
              }}
            >
              최신 초안 불러오기
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
