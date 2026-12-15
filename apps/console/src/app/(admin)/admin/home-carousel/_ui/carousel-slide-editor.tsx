"use client";
import type { UseFormReturn } from "react-hook-form";
import type { SaveHomeCarouselDraft } from "@oioi-bwg/contracts/home-carousel";
import { ImageCarousel } from "@oioi-bwg/ui/image-carousel";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";

export function CarouselSlideEditor({
  form,
  slide,
  index,
  total,
  formKey,
  move,
  remove,
  readOnly,
  onReplace,
}: {
  form: UseFormReturn<SaveHomeCarouselDraft>;
  slide: SaveHomeCarouselDraft["items"][number];
  index: number;
  total: number;
  formKey: string;
  move: (from: number, to: number) => void;
  remove: (index: number) => void;
  readOnly: boolean;
  onReplace?: () => void;
}) {
  return (
    <section
      key={formKey}
      aria-label={`이미지 ${index + 1} ${readOnly ? "조회" : "편집"}`}
      className="space-y-4 py-6"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto text-sm font-semibold">이미지 {index + 1}</h3>
        {!readOnly && (
          <>
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label={`이미지 ${index + 1} 위로`}
              disabled={index === 0}
              onClick={() => move(index, index - 1)}
            >
              위로
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label={`이미지 ${index + 1} 아래로`}
              disabled={index === total - 1}
              onClick={() => move(index, index + 1)}
            >
              아래로
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label={`이미지 ${index + 1} 초안에서 제거`}
              onClick={() => remove(index)}
            >
              제거
            </Button>
          </>
        )}
      </div>
      <ImageCarousel
        label={`이미지 ${index + 1} 원본`}
        preview
        items={[
          {
            ...slide,
            id: formKey,
            href: null,
            alt: slide.alt || "이미지 설명 입력 전",
          },
        ]}
      />
      {onReplace && (
        <Button type="button" size="sm" variant="outline" onClick={onReplace}>
          이미지 교체
        </Button>
      )}
      <div className="space-y-2">
        <label htmlFor={`name-${formKey}`} className="text-sm font-medium">
          관리용 이름
        </label>
        <Input
          id={`name-${formKey}`}
          maxLength={100}
          {...form.register(`items.${index}.name`)}
          aria-invalid={!!form.formState.errors.items?.[index]?.name}
        />
        {form.formState.errors.items?.[index]?.name && (
          <p role="alert" className="text-destructive text-xs">
            관리용 이름을 입력해 주세요. 최대 100자입니다.
          </p>
        )}
      </div>
      <div className="space-y-2">
        <label htmlFor={`alt-${formKey}`} className="text-sm font-medium">
          이미지 설명 <span className="text-muted-foreground font-normal">(필수)</span>
        </label>
        <Input
          id={`alt-${formKey}`}
          maxLength={500}
          {...form.register(`items.${index}.alt`)}
          aria-invalid={!!form.formState.errors.items?.[index]?.alt}
          aria-describedby={`alt-help-${formKey}`}
        />
        <p id={`alt-help-${formKey}`} className="text-muted-foreground text-xs">
          이미지의 글과 전달할 내용을 적어 주세요. 스크린리더에서도 읽습니다.
        </p>
        {form.formState.errors.items?.[index]?.alt && (
          <p role="alert" className="text-destructive text-xs">
            이미지 설명을 입력해 주세요. 최대 500자입니다.
          </p>
        )}
      </div>
      <div className="space-y-2">
        <label htmlFor={`href-${formKey}`} className="text-sm font-medium">
          이동 링크 <span className="text-muted-foreground font-normal">(선택)</span>
        </label>
        <Input
          id={`href-${formKey}`}
          placeholder="/albums/앨범 또는 https://…"
          {...form.register(`items.${index}.href`)}
          aria-invalid={!!form.formState.errors.items?.[index]?.href}
        />
        {form.formState.errors.items?.[index]?.href && (
          <p role="alert" className="text-destructive text-xs">
            /로 시작하는 내부 경로나 https:// 주소를 입력해 주세요.
          </p>
        )}
      </div>
      <label className="flex min-h-10 items-center gap-3 text-sm">
        <input
          type="checkbox"
          className="accent-primary h-4 w-4"
          {...form.register(`items.${index}.isEnabled`)}
        />
        공개에 포함
      </label>
    </section>
  );
}
