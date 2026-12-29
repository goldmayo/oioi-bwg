import { useState } from "react";
import type { LyricsData } from "@oioi-bwg/contracts/song";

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

import type { useGuideDraftEditor } from "../_model/use-guide-draft-editor";

type DraftEditor = ReturnType<typeof useGuideDraftEditor>;

function describeLine(line: LyricsData[number]) {
  const segments = line.segments.map((segment) => {
    const labels = [
      segment.isCheer && "응원",
      segment.isEcho && "에코",
      segment.startTimeOffset !== undefined && `+${segment.startTimeOffset}초`,
    ].filter(Boolean);
    return labels.length ? `[${labels.join(" · ")}] ${segment.text}` : segment.text;
  });
  return `${line.startTime}초 · ${line.isExtra ? "추임새" : "가사"} · ${segments.join(" ")}`;
}

function DraftComparison({ current, latest }: { current: LyricsData; latest: LyricsData }) {
  const [copyStatus, setCopyStatus] = useState<string>();
  const differences = Array.from(
    { length: Math.max(current.length, latest.length) },
    (_, index) => index,
  ).filter((index) => JSON.stringify(current[index]) !== JSON.stringify(latest[index]));
  async function copyLyrics() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(current, null, 2));
      setCopyStatus("시간과 표시를 포함한 내 가사를 복사했습니다.");
    } catch {
      setCopyStatus("자동 복사에 실패했습니다. 아래 내 가사를 선택해 직접 복사하세요.");
    }
  }
  return (
    <div className="min-h-0 space-y-3 overflow-y-auto text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p>
          내 입력 {current.length}행 · 최신본 {latest.length}행 · 차이 {differences.length}행
        </p>
        <Button type="button" variant="outline" size="sm" onClick={copyLyrics}>
          내 가사 복사
        </Button>
      </div>
      {copyStatus && <p role="status">{copyStatus}</p>}
      {copyStatus && (
        <details>
          <summary className="cursor-pointer">내 가사 원문</summary>
          <textarea
            readOnly
            aria-label="내 가사 원문"
            className="mt-2 h-32 w-full rounded-md border p-2 font-mono text-xs"
            value={JSON.stringify(current, null, 2)}
          />
        </details>
      )}
      {differences.map((index) => (
        <div key={index} className="space-y-1 border-t pt-3 wrap-anywhere">
          <p className="font-semibold">{index + 1}행</p>
          <p className="whitespace-pre-wrap">
            <span className="text-muted-foreground">내 입력 · </span>
            {current[index] ? describeLine(current[index]) : "행 없음"}
          </p>
          <p className="whitespace-pre-wrap">
            <span className="text-muted-foreground">최신본 · </span>
            {latest[index] ? describeLine(latest[index]) : "행 없음"}
          </p>
        </div>
      ))}
    </div>
  );
}

export function DraftRecovery({
  editor,
  problem,
}: {
  editor: DraftEditor;
  problem: NonNullable<DraftEditor["problem"]>;
}) {
  const { check, checkLatest, dismissCheck, acceptLatest, needsReplacement } = editor;
  return (
    <Dialog
      open={check.state === "ready"}
      onOpenChange={(open) => {
        if (open) void checkLatest();
        else dismissCheck();
      }}
    >
      <div className="bg-muted flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2 text-sm">
        <div role="alert" className="min-w-0 flex-1 basis-52">
          <p>
            {problem.kind === "conflict"
              ? "작업본 버전이 달라 저장하지 못했습니다."
              : "작업본 저장 결과를 확인하지 못했습니다."}{" "}
            내 입력을 유지하고 있습니다.
          </p>
          {check.state === "failed" && (
            <p className="text-destructive">최신본을 불러오지 못했습니다. 다시 확인하세요.</p>
          )}
          {check.state === "mismatch" && (
            <p className="text-destructive">
              곡·공연 모드 또는 기준 영상이 달라 교체할 수 없습니다.
            </p>
          )}
          {check.state === "changed" && (
            <p>비교 중 내용이 바뀌었습니다. 최신본을 다시 확인하세요.</p>
          )}
        </div>
        <DialogTrigger asChild>
          <Button type="button" size="sm" variant="outline" disabled={check.state === "loading"}>
            {check.state === "loading" ? "확인 중" : "최신본 확인"}
          </Button>
        </DialogTrigger>
      </div>
      {check.state === "ready" && (
        <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-xl" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>내 입력과 최신본 비교</DialogTitle>
            <DialogDescription className="wrap-anywhere">
              {editor.song.title} · 저장 요청 버전 {problem.expectedVersion} · 확인한 버전{" "}
              {check.latest.lockVersion}
            </DialogDescription>
          </DialogHeader>
          <DraftComparison current={check.current} latest={check.latest.lyrics} />
          <p className="text-sm">
            {needsReplacement
              ? "교체하면 저장 요청 이후 수정한 내용까지 최신본으로 바뀝니다. 실행 취소로 되돌릴 수 있습니다."
              : check.latest.lockVersion === problem.expectedVersion
                ? "확인한 버전이 저장 요청 전과 같습니다. 입력을 유지한 채 다시 저장할 수 있습니다."
                : "최신본이 내 입력 또는 제출한 가사와 같습니다. 확인한 버전으로 이어서 편집하면 추가로 수정한 내용은 미저장 상태로 남습니다."}{" "}
            공개 상태는 바뀌지 않습니다.
          </p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={dismissCheck}>
              계속 편집
            </Button>
            <Button
              type="button"
              variant={needsReplacement ? "destructive" : "default"}
              onClick={acceptLatest}
            >
              {needsReplacement ? "최신본으로 교체" : "확인한 버전 사용"}
            </Button>
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  );
}
