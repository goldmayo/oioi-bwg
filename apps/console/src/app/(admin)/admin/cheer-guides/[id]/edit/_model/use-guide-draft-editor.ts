import { useCallback, useRef, useState } from "react";
import { consolePolicy } from "@oioi-bwg/authorization";
import type { AdminCheerGuideEditor } from "@oioi-bwg/contracts/cheer-guide";
import type { LyricsData, SaveAdminSongLyrics } from "@oioi-bwg/contracts/song";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";

import { useAdminReauthentication, useConsoleAbility } from "@/features/auth";
import type { GuideDraftHandle } from "@/features/manage-lyrics";

import {
  cheerGuideMutations,
  cheerGuideQueries,
  cheerGuideQueryKeys,
} from "@/entities/cheer-guide";
import { songQueryKeys } from "@/entities/song";

import { ApiError, isMutationOutcomeUnknown } from "@/shared/api/http-errors";

interface DraftProblem {
  kind: "conflict" | "unknown";
  expectedVersion: number;
  submitted: LyricsData;
}

type DraftCheck =
  | { state: "idle" | "loading" | "failed" | "mismatch" | "changed" }
  | { state: "ready"; latest: AdminCheerGuideEditor; current: LyricsData };

export function useGuideDraftEditor(id: string) {
  const client = useQueryClient();
  const { data, refetch } = useSuspenseQuery({
    ...cheerGuideQueries.editor(id),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  // 편집 시작 snapshot을 유지한다. refetch는 입력과 CAS 기준 버전을 바꾸지 않는다.
  const [guide, setGuide] = useState(data);
  const handle = useRef<GuideDraftHandle>(null);
  const [problem, setProblem] = useState<DraftProblem>();
  const [check, setCheck] = useState<DraftCheck>({ state: "idle" });
  const [rejection, setRejection] = useState<string>();
  const ability = useConsoleAbility();
  const recovery = useAdminReauthentication();
  const canManage = consolePolicy.canManage(ability) && !recovery.requiresReauthentication;
  const { mutateAsync } = useMutation({
    ...cheerGuideMutations.saveDraft(guide.id),
    meta: { skipGlobalError: true },
    onError: recovery.handleMutationError,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: cheerGuideQueryKeys.editor(guide.id) });
      void client.invalidateQueries({ queryKey: cheerGuideQueryKeys.adminList() });
      void client.invalidateQueries({ queryKey: songQueryKeys.adminInformation(guide.song.id) });
    },
  });
  const saveSongData = useCallback(
    async (songId: string, input: SaveAdminSongLyrics) => {
      if (!canManage)
        throw new ApiError(recovery.requiresReauthentication ? 401 : 403, {
          code: recovery.requiresReauthentication ? "UNAUTHENTICATED" : "FORBIDDEN",
          message: "관리자 로그인과 권한을 확인해주세요.",
        });
      if (
        problem ||
        songId !== guide.song.id ||
        input.guideWrite?.guideId !== guide.id ||
        input.youtubeId !== guide.referenceYoutubeId
      )
        throw new ApiError(409, {
          code: "CHEER_GUIDE_CONFLICT",
          message: "편집 중인 응원법과 기준 영상을 확인해주세요.",
        });
      const expectedVersion = input.guideWrite.lockVersion;
      setRejection(undefined);
      try {
        const saved = await mutateAsync({
          expectedLockVersion: expectedVersion,
          lyrics: input.lyrics,
        });
        if (saved.id !== guide.id || saved.lockVersion <= expectedVersion)
          throw new Error("Unexpected draft version");
        return {
          id: guide.song.id,
          guideWrite: { guideId: saved.id, lockVersion: saved.lockVersion },
        };
      } catch (error) {
        const conflict = error instanceof ApiError && error.code === "CHEER_GUIDE_CONFLICT";
        if (conflict || isMutationOutcomeUnknown(error)) {
          setProblem({
            kind: conflict ? "conflict" : "unknown",
            expectedVersion,
            submitted: input.lyrics,
          });
        } else if (error instanceof ApiError && error.status !== 401) {
          setRejection(error.message);
        }
        throw error;
      }
    },
    [canManage, recovery.requiresReauthentication, guide, mutateAsync, problem],
  );
  async function checkLatest() {
    if (!canManage || !problem || check.state === "loading") return;
    setCheck({ state: "loading" });
    try {
      const { data: latest } = await refetch({ throwOnError: true });
      if (
        !latest ||
        !handle.current ||
        latest.lockVersion < problem.expectedVersion ||
        (problem.kind === "conflict" && latest.lockVersion === problem.expectedVersion)
      ) {
        setCheck({ state: "failed" });
        return;
      }
      if (
        latest.id !== guide.id ||
        latest.song.id !== guide.song.id ||
        latest.mode !== guide.mode ||
        latest.referenceYoutubeId !== guide.referenceYoutubeId
      ) {
        setCheck({ state: "mismatch" });
        return;
      }
      setCheck({ state: "ready", latest, current: handle.current.readLyrics() });
    } catch (error) {
      recovery.handleMutationError(error);
      setCheck({ state: "failed" });
    }
  }
  function acceptLatest() {
    if (!canManage || !problem || check.state !== "ready" || !handle.current) return;
    const { latest, current } = check;
    // 비교 도중 추가 입력이나 다른 조회가 들어오면 확인하지 않은 내용으로 교체하지 않는다.
    if (
      JSON.stringify(current) !== JSON.stringify(handle.current.readLyrics()) ||
      client.getQueryData<AdminCheerGuideEditor>(cheerGuideQueryKeys.editor(guide.id))
        ?.lockVersion !== latest.lockVersion
    ) {
      setCheck({ state: "changed" });
      return;
    }
    if (latest.lockVersion > problem.expectedVersion) {
      handle.current.acceptSnapshot(
        latest.lyrics,
        { guideId: latest.id, lockVersion: latest.lockVersion },
        needsReplacement,
      );
      setGuide(latest);
    }
    setProblem(undefined);
    setCheck({ state: "idle" });
  }
  const needsReplacement =
    !!problem &&
    check.state === "ready" &&
    check.latest.lockVersion > problem.expectedVersion &&
    JSON.stringify(check.latest.lyrics) !== JSON.stringify(problem.submitted) &&
    JSON.stringify(check.latest.lyrics) !== JSON.stringify(check.current);
  return {
    problem,
    check,
    checkLatest,
    dismissCheck: () => setCheck({ state: "idle" }),
    acceptLatest,
    needsReplacement,
    rejection,
    guide,
    recovery,
    canManage,
    saveSongData,
    song: {
      draft: { handle, saveBlocked: !!problem },
      id: guide.song.id,
      title: `${guide.song.title} · ${guide.mode === "CONCERT" ? "콘서트" : "페스티벌"}`,
      albumName: guide.song.albumName,
      youtubeId: guide.referenceYoutubeId,
      lyrics: guide.lyrics,
      guideWrite: { guideId: guide.id, lockVersion: guide.lockVersion },
    },
  };
}
