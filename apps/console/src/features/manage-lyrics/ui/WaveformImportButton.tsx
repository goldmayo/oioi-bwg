"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";

import { readWaveformImport, waveformMutations, waveformQueryKeys } from "@/entities/waveform";

import { ApiError, isMutationOutcomeUnknown } from "@/shared/api/http-errors";
import { adminLinks } from "@/shared/config/admin-routes";
import { Button } from "@/shared/ui/button";

import { checkWaveformImport } from "../model/check-waveform-import";

interface WaveformImportProps {
  accountId: string;
  songId: string;
  videoId: string;
  disabled: boolean;
  videoChanged: boolean;
  onError: (error: unknown) => void;
}

const checkMessages = {
  unknown: "등록 결과를 받지 못했습니다. 먼저 저장된 파형을 확인하세요.",
  checking: "현재 곡과 참고 영상의 파형을 확인하고 있습니다.",
  matches: "현재 파형이 선택한 파일과 일치합니다. 다시 등록할 필요가 없습니다.",
  differs:
    "현재 파형이 선택한 파일과 다릅니다. 다시 등록하면 다른 담당자의 변경을 덮어쓸 수 있습니다.",
  missing: "현재 영상에 저장된 파형이 없습니다. 처리 중일 수 있으니 잠시 후 다시 확인하세요.",
  changed: "곡 또는 참고 영상이 달라졌습니다. 편집 중인 곡과 영상을 확인하세요.",
  failed: "현재 파형을 확인하지 못했습니다. 잠시 후 다시 확인하세요.",
};

export function WaveformImportButton(props: WaveformImportProps) {
  return <ImportControl key={`${props.accountId}:${props.songId}:${props.videoId}`} {...props} />;
}

function ImportControl({
  accountId,
  songId,
  videoId,
  disabled,
  videoChanged,
  onError,
}: WaveformImportProps) {
  const input = useRef<HTMLInputElement>(null);
  const readingFile = useRef<File | null>(null);
  const [reading, setReading] = useState(false);
  const [fileError, setFileError] = useState<string>();
  const [check, setCheck] = useState<keyof typeof checkMessages>("unknown");
  const queryClient = useQueryClient();
  const upload = useMutation({
    ...waveformMutations.import(accountId, songId),
    onError,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: waveformQueryKeys.all(accountId) });
    },
  });
  const unavailable = disabled || videoChanged;
  useEffect(
    () => () => {
      readingFile.current = null;
    },
    [unavailable],
  );
  const unknown = upload.isError && isMutationOutcomeUnknown(upload.error);
  const pending = reading || upload.isPending;
  const blocked = unavailable || pending || unknown;

  async function register(file: File) {
    if (blocked || readingFile.current) return;
    readingFile.current = file;
    upload.reset();
    setFileError(undefined);
    setReading(true);
    try {
      const data = await readWaveformImport(file, videoId);
      if (readingFile.current === file) upload.mutate(data);
    } catch (error) {
      setFileError(error instanceof ApiError ? error.message : "파형 파일을 읽지 못했습니다.");
    } finally {
      readingFile.current = null;
      setReading(false);
    }
  }

  async function checkCurrent() {
    if (unavailable || !unknown || check === "checking") return;
    setCheck("checking");
    try {
      setCheck(await checkWaveformImport(queryClient, accountId, songId, upload.variables));
    } catch (error) {
      onError(error);
      setCheck("failed");
    }
  }

  return (
    <div className="space-y-2 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={input}
          type="file"
          accept=".json,application/json"
          aria-label="waveform JSON 파일"
          hidden
          disabled={blocked}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void register(file);
          }}
        />
        {unknown ? (
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={unavailable || check === "checking"}
              title="저장된 파형과 선택한 파일 비교"
              className="h-9"
              onClick={() => void checkCurrent()}
            >
              {check === "unknown"
                ? "현재 파형 확인"
                : check === "checking"
                  ? "확인 중…"
                  : "파형 다시 확인"}
            </Button>
            {(check === "matches" || check === "differs" || check === "missing") && (
              <Button
                type="button"
                title="확인 마침"
                variant="ghost"
                size="sm"
                className="h-9"
                disabled={unavailable}
                onClick={() => {
                  upload.reset();
                  setCheck("unknown");
                }}
              >
                확인 마침
              </Button>
            )}
          </>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={blocked}
            title="waveform JSON 등록"
            className="h-9"
            onClick={() => input.current?.click()}
          >
            {pending ? "waveform JSON 등록 중…" : "waveform JSON 등록"}
          </Button>
        )}
        {upload.data ? (
          <Link
            className="inline-flex min-h-8 items-center underline underline-offset-4"
            href={adminLinks.waveformJob(upload.data.id)}
          >
            등록 결과 확인
          </Link>
        ) : null}
      </div>
      {videoChanged && (
        <p className="text-muted-foreground">참고 영상 변경을 저장하고 화면을 다시 열어주세요.</p>
      )}
      {unknown ? (
        <p
          role={check === "matches" || check === "checking" ? "status" : "alert"}
          className="leading-relaxed"
        >
          {checkMessages[check]}
        </p>
      ) : fileError || upload.error ? (
        <p role="alert" className="text-destructive">
          {fileError ?? upload.error?.message}
        </p>
      ) : null}
    </div>
  );
}
