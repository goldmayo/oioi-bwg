import { useState } from "react";
import type { AdminHomeCarousel, SaveHomeCarouselDraft } from "@oioi-bwg/contracts/home-carousel";

import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/dialog";

import type { useCarouselEditor } from "../_model/use-carousel-editor";

type Editor = ReturnType<typeof useCarouselEditor>;

function conflictStatus({ fetchStatus, latest, blockedMessage, queryError }: Editor) {
  if (fetchStatus === "paused") return "연결이 복구되면 최신 초안을 조회합니다.";
  if (fetchStatus === "fetching") return "최신 초안을 조회하고 있습니다.";
  if (latest) return "최신 초안과 비교한 뒤 교체할 수 있습니다.";
  if (blockedMessage) return blockedMessage;
  if (queryError) return "최신 초안을 조회하지 못했습니다.";
  return "편집을 시작한 시점보다 새로운 버전을 확인하지 못했습니다.";
}

function draftDifferences(
  items: SaveHomeCarouselDraft["items"],
  saved: AdminHomeCarousel["draftSlides"],
) {
  const differences = new Set<string>();
  if (items.length !== saved.length) differences.add("이미지 수");
  items.forEach((item, index) => {
    if (!item.id || item.id !== saved[index]?.id) differences.add("이미지 구성·순서");
    const next = saved.find((slide) => slide.id === item.id);
    if (!next) return;
    if (
      item.image.url !== next.image.url ||
      item.image.width !== next.image.width ||
      item.image.height !== next.image.height
    )
      differences.add("이미지 파일·크기");
    if (item.name !== next.name) differences.add("관리용 이름");
    if (item.alt !== next.alt) differences.add("이미지 설명");
    if ((item.href || null) !== next.href) differences.add("링크");
    if (item.isEnabled !== next.isEnabled) differences.add("공개 포함 여부");
  });
  return [...differences].join(", ");
}

export function DraftConflict({ editor }: { editor: Editor }) {
  const { latest, busy, fetchStatus, form } = editor;
  const [version, setVersion] = useState<number | null>(null);
  const pending = fetchStatus !== "idle";
  const confirmed = latest && latest.lockVersion === version;
  const items = form.getValues("items");
  const differences = confirmed ? draftDifferences(items, latest.draftSlides) : "";
  return (
    <div className="bg-muted mb-5 flex flex-wrap items-center gap-3 rounded-md border p-4">
      <p role="status" className="min-w-0 flex-1 basis-64 text-sm">
        홈 이미지가 변경되었습니다. 현재 입력은 유지됩니다. {conflictStatus(editor)}
      </p>
      <Dialog
        open={version !== null}
        onOpenChange={(open) => setVersion(open && latest ? latest.lockVersion : null)}
      >
        {latest ? (
          <DialogTrigger asChild>
            <Button variant="outline" type="button" disabled={busy}>
              최신 초안 확인
            </Button>
          </DialogTrigger>
        ) : (
          !editor.blockedMessage && (
            <Button
              variant="outline"
              type="button"
              disabled={busy || pending}
              onClick={() => void editor.refetch()}
            >
              최신 초안 다시 조회
            </Button>
          )
        )}
        <DialogContent
          showCloseButton={false}
          className="max-h-[calc(100dvh-2rem)] overflow-y-auto motion-reduce:animate-none"
        >
          <DialogHeader>
            <DialogTitle>최신 초안으로 바꿀까요?</DialogTitle>
            <DialogDescription>
              {confirmed ? (
                <>
                  현재 입력 {items.length}개를 최신 초안 {latest.draftSlides.length}개로 교체합니다.
                  저장하지 않은 변경 사항은 사라집니다. 공개본은 바뀌지 않습니다.
                </>
              ) : (
                "최신 초안을 다시 확인해 주세요. 현재 입력은 유지됩니다."
              )}
            </DialogDescription>
          </DialogHeader>
          {confirmed && (
            <p className="text-sm">
              {differences ? `달라지는 항목 · ${differences}` : "초안 내용은 같습니다."}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setVersion(null)}>
              계속 편집
            </Button>
            <Button
              type="button"
              disabled={busy || !confirmed}
              onClick={() => {
                if (version !== null) editor.replaceDraft(version);
                setVersion(null);
              }}
            >
              최신 초안으로 교체
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
