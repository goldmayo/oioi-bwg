"use client";

import { useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  type AdminHomeCarousel,
  type SaveHomeCarouselDraft,
  saveHomeCarouselDraftSchema,
} from "@oioi-bwg/contracts/home-carousel";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";

import { homeCarouselQueryKeys } from "@/entities/home-carousel";
import { homeCarouselMutations, homeCarouselQueries } from "@/entities/home-carousel/api";

import { ApiError, ClientContractError, ClientTransportError } from "@/shared/api/http-errors";

function values(data: AdminHomeCarousel): SaveHomeCarouselDraft {
  return {
    expectedLockVersion: data.lockVersion,
    items: data.draftSlides.map((slide) => ({ ...slide, href: slide.href ?? "" })),
  };
}

function blockedQueryMessage(error: unknown) {
  if (error instanceof ClientContractError) return "최신 초안의 응답 형식을 확인할 수 없습니다.";
  if (
    (error instanceof ApiError || error instanceof ClientTransportError) &&
    error.status !== undefined &&
    error.status < 500
  )
    return error.message;
  return null;
}

export interface CarouselAccess {
  canView: boolean;
  canSaveDraft: boolean;
  canUploadImage: boolean;
  canReplaceDraftImage: boolean;
  canPublish: boolean;
  canUnpublish: boolean;
}

export function useCarouselEditor(
  access: CarouselAccess,
  onMutationError?: (reason: unknown) => void,
) {
  const {
    data,
    fetchStatus,
    isSuccess,
    error: queryError,
    refetch,
  } = useSuspenseQuery({
    ...homeCarouselQueries.admin(),
    refetchOnMount: access.canView,
    refetchOnWindowFocus: access.canView,
    refetchOnReconnect: access.canView,
  });
  const client = useQueryClient();
  const [base, setBase] = useState(data);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [hasConflict, setHasConflict] = useState(false);
  const conflict = hasConflict || data.lockVersion !== base.lockVersion;
  const latest =
    isSuccess && fetchStatus === "idle" && data.lockVersion > base.lockVersion ? data : undefined;
  // 폼 입력의 빈 링크는 HTTP 계약의 null로 변환한 뒤 resolver에서 검증한다.
  const form = useForm<SaveHomeCarouselDraft>({
    defaultValues: values(base),
    resolver: async (input, context, options) =>
      zodResolver(saveHomeCarouselDraftSchema)(
        {
          ...input,
          items: input.items.map((item) => ({ ...item, href: item.href?.trim() || null })),
        },
        context,
        options,
      ),
  });
  const fields = useFieldArray({ control: form.control, name: "items", keyName: "formKey" });
  const save = useMutation(homeCarouselMutations.save());
  const publish = useMutation(homeCarouselMutations.publish());
  const unpublish = useMutation(homeCarouselMutations.unpublish());
  const upload = useMutation(homeCarouselMutations.upload());
  const busy = save.isPending || publish.isPending || unpublish.isPending || upload.isPending;
  const fail = (reason: unknown) => {
    onMutationError?.(reason);
    setNotice("");
    if (reason instanceof ApiError && reason.code === "HOME_CAROUSEL_CONFLICT") {
      setError("");
      setHasConflict(true);
      void refetch();
      return;
    }
    if (reason instanceof ApiError && reason.status === 401) {
      setError("");
      return;
    }
    setError(
      reason instanceof ApiError || reason instanceof ClientTransportError
        ? reason.message
        : "요청을 처리하지 못했습니다. 다시 시도해 주세요.",
    );
  };
  const resetDraft = (next: AdminHomeCarousel, message: string) => {
    setBase(next);
    form.reset(values(next));
    setHasConflict(false);
    setError("");
    setNotice(message);
  };
  const acceptMutation = (next: AdminHomeCarousel, message: string) => {
    resetDraft(next, message);
    client.setQueryData(homeCarouselQueryKeys.admin(), next);
    void client.invalidateQueries({ queryKey: homeCarouselQueryKeys.admin() });
  };
  const replaceDraft = (confirmedVersion: number) => {
    // 확인창을 연 뒤 시작한 재조회가 렌더보다 먼저 캐시를 바꿀 수 있다.
    const current = client.getQueryState<AdminHomeCarousel>(homeCarouselQueryKeys.admin());
    if (
      !access.canView ||
      busy ||
      !latest ||
      latest.lockVersion !== confirmedVersion ||
      current?.fetchStatus !== "idle" ||
      current.status !== "success" ||
      current.data !== latest
    )
      return;
    resetDraft(latest, "최신 초안으로 교체했습니다.");
  };
  const saveDraft = form.handleSubmit(
    async (input) => {
      if (!access.canSaveDraft || busy || conflict) return;
      try {
        acceptMutation(
          await save.mutateAsync(input),
          access.canPublish
            ? "초안을 저장했습니다. 공개본에 반영하려면 저장된 초안 공개를 눌러 주세요."
            : "초안을 저장했습니다. 공개하려면 슈퍼 관리자에게 요청해 주세요.",
        );
      } catch (reason) {
        fail(reason);
      }
    },
    () => {
      setNotice("");
      setError("입력한 내용을 확인해 주세요. 이름, 이미지 설명과 링크 형식을 확인할 수 있습니다.");
    },
  );
  const changePublication = async (show: boolean) => {
    if (show ? !access.canPublish : !access.canUnpublish) return;
    if (form.formState.isDirty || busy || conflict) return;
    try {
      const input = { expectedLockVersion: base.lockVersion };
      acceptMutation(
        await (show ? publish : unpublish).mutateAsync(input),
        show
          ? "저장된 초안을 공개했습니다. 사용자 웹을 새로 열면 반영됩니다."
          : "홈 이미지를 모두 숨겼습니다. 초안은 보존됩니다.",
      );
    } catch (reason) {
      fail(reason);
    }
  };
  const uploadImage = async (file: File, index?: number) => {
    if (!access.canUploadImage || busy) return;
    if (index !== undefined && !access.canReplaceDraftImage) return;
    if (access.canReplaceDraftImage && index === undefined && fields.fields.length >= 10) return;
    setNotice("");
    setError("");
    if (
      !["image/avif", "image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      !file.size ||
      file.size > 5 * 1024 * 1024
    ) {
      setError("AVIF, JPEG, PNG, WebP 이미지를 5MB 이하로 선택해 주세요.");
      return;
    }
    try {
      const image = await upload.mutateAsync(file);
      if (!access.canReplaceDraftImage) {
        setNotice("이미지를 업로드했습니다. 초안과 공개본은 변경되지 않았습니다.");
        return;
      }
      if (index === undefined)
        fields.append({
          name: file.name.replace(/\.[^.]+$/, "").slice(0, 100) || "새 이미지",
          image,
          alt: "",
          href: "",
          isEnabled: false,
        });
      else form.setValue(`items.${index}.image`, image, { shouldDirty: true });
      setNotice(
        "이미지를 업로드했습니다. 이미지 설명과 공개 포함 여부를 확인한 뒤 초안을 저장해 주세요.",
      );
    } catch (reason) {
      fail(reason);
    }
  };
  return {
    form,
    fields,
    base,
    uploadedImage: upload.data,
    data,
    busy,
    fetchStatus,
    queryError,
    blockedMessage: blockedQueryMessage(queryError),
    error,
    notice,
    conflict,
    saveDraft,
    changePublication,
    uploadImage,
    latest,
    refetch,
    replaceDraft,
  };
}
