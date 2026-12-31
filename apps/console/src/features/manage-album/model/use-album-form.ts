import { useCallback, useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import type { AdminAlbumSummary } from "@/entities/album";

import {
  ApiError,
  getValidationFieldErrors,
  isMutationOutcomeUnknown,
} from "@/shared/api/http-errors";

import { type AlbumFormInput, albumFormSchema, type AlbumFormValues } from "./schemas";

export type UploadAlbumImage = (formData: FormData) => Promise<{
  success: boolean;
  url?: string;
  error?: string;
  code?: "VALIDATION_ERROR" | "UNAUTHENTICATED" | "FORBIDDEN";
}>;
export interface AlbumFormOptions {
  album?: AdminAlbumSummary;
  canSubmit?: boolean;
  onUploadImage: UploadAlbumImage;
  onSubmit: (values: AlbumFormValues) => Promise<void | "refresh-failed">;
  onSaved: () => void;
}

type AlbumPhase =
  | "editing"
  | "uploading"
  | "upload-unknown"
  | "saving"
  | "save-unknown"
  | "refresh-failed"
  | "saved";

export function useAlbumForm({
  album,
  canSubmit = true,
  onUploadImage,
  onSubmit,
  onSaved,
}: AlbumFormOptions) {
  const [phase, setPhase] = useState<AlbumPhase>("editing");
  const [uploadedUrl, setUploadedUrl] = useState<string>();
  const [uploadIssue, setUploadIssue] = useState<string>();
  const canEdit = canSubmit && phase === "editing";
  const busy = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const invalidField = useRef<keyof AlbumFormValues | null>(null);
  const form = useForm<AlbumFormInput, unknown, AlbumFormValues>({
    resolver: zodResolver(albumFormSchema),
    defaultValues: {
      name: album?.name ?? "",
      slug: album?.slug ?? "",
      imgUrl: album?.imgUrl ?? "",
      color: album?.color ?? "#000000",
      releaseDate: album?.releaseDate?.split("T")[0] ?? "",
      isVisible: album?.isVisible ?? true,
    },
  });
  // 서버 오류가 도착한 시점에는 fieldset이 잠겨 있다. 잠금 해제 후 첫 오류로 이동한다.
  useEffect(() => {
    if (!canEdit || !invalidField.current) return;
    form.setFocus(invalidField.current);
    invalidField.current = null;
  }, [canEdit, form, form.formState.submitCount]);
  const uploadImage = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const input = event.currentTarget;
      const file = input.files?.[0];
      if (!file || !canEdit || busy.current) return;
      busy.current = true;
      setPhase("uploading");
      setUploadIssue(undefined);
      try {
        const data = new FormData();
        data.append("file", file);
        const result = await onUploadImage(data);
        if (result.success && result.url) {
          setUploadedUrl(result.url);
          form.setValue("imgUrl", result.url, { shouldValidate: true, shouldDirty: true });
          setPhase("editing");
        } else if (result.code === "VALIDATION_ERROR") {
          form.setError("imgUrl", {
            type: "upload",
            message: result.error || "이미지 파일을 확인하세요.",
          });
          invalidField.current = "imgUrl";
          setPhase("editing");
        } else if (result.code === "UNAUTHENTICATED" || result.code === "FORBIDDEN") {
          setPhase("editing");
        } else {
          setUploadIssue(result.error);
          setPhase("upload-unknown");
        }
      } catch {
        setPhase("upload-unknown");
      } finally {
        busy.current = false;
        input.value = "";
      }
    },
    [canEdit, form, onUploadImage],
  );
  const handleSubmit = useCallback(
    async (values: AlbumFormValues) => {
      if (!canEdit || busy.current) return;
      busy.current = true;
      setPhase("saving");
      form.clearErrors("root.server");
      let result;
      try {
        result = await onSubmit(values);
      } catch (error) {
        if (isMutationOutcomeUnknown(error)) {
          setPhase("save-unknown");
          return;
        }
        setPhase("editing");
        const fieldErrors = getValidationFieldErrors(error);
        for (const field of albumFormSchema.keyof().options) {
          const message = fieldErrors?.[field]?.[0];
          if (message) {
            invalidField.current ??= field;
            form.setError(field, { message });
          }
        }
        if (error instanceof ApiError && error.code === "ALBUM_SLUG_ALREADY_EXISTS") {
          invalidField.current = "slug";
          form.setError("slug", { message: error.message });
        } else if (!invalidField.current)
          form.setError("root.server", {
            message: error instanceof Error ? error.message : "앨범 저장에 실패했습니다.",
          });
        return;
      } finally {
        busy.current = false;
      }
      setPhase(result === "refresh-failed" ? "refresh-failed" : "saved");
      if (result !== "refresh-failed") onSaved();
    },
    [canEdit, form, onSubmit, onSaved],
  );
  return {
    form,
    handleSubmit,
    uploadImage,
    fileInputRef,
    phase,
    uploadedUrl,
    uploadIssue,
    canEdit,
    isBusy: phase === "saving" || phase === "uploading",
    isSaved: phase === "saved" || phase === "refresh-failed",
    resume: () => setPhase("editing"),
  };
}
