"use client";

import { useCallback, useMemo } from "react";
import { consolePolicy } from "@oioi-bwg/authorization";
import type { SaveAdminSongLyrics } from "@oioi-bwg/contracts/song";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";

import {
  AdminReauthenticationNotice,
  authAbilityQueries,
  createClientAbility,
  useAdminReauthentication,
} from "@/features/auth";
import {
  type EditorReturnTarget,
  LazyLyricsEditor,
  type SongEditor,
} from "@/features/manage-lyrics";

import { cheerGuideQueryKeys } from "@/entities/cheer-guide";
import { songQueryKeys } from "@/entities/song";
import { songMutations } from "@/entities/song/api";
import { waveformQueryKeys } from "@/entities/waveform";

import { ApiError } from "@/shared/api/http-errors";

import { getEditorReturnTarget } from "../../../_lib/editor-return-target";

/** Ability와 Song mutation을 lazy lyric editor에 연결하는 route-private 조합 경계다. */
export function AdminLyricsEditor({
  song,
  accountId,
  returnTo,
}: {
  song: SongEditor;
  accountId: string;
  returnTo?: EditorReturnTarget;
}) {
  const queryClient = useQueryClient();
  const { data } = useSuspenseQuery(authAbilityQueries.current());
  const ability = useMemo(() => createClientAbility(data.rules), [data.rules]);
  const recovery = useAdminReauthentication();
  const canManage = consolePolicy.canManage(ability) && !recovery.requiresReauthentication;
  const { mutateAsync: saveLyrics } = useMutation({
    ...songMutations.saveLyrics(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: songQueryKeys.adminList() });
      void queryClient.invalidateQueries({ queryKey: cheerGuideQueryKeys.adminList() });
      void queryClient.invalidateQueries({ queryKey: waveformQueryKeys.song(accountId, song.id) });
    },
    onError: recovery.handleMutationError,
  });

  const saveSongData = useCallback(
    async (id: string, input: SaveAdminSongLyrics) => {
      if (!canManage) {
        throw new ApiError(recovery.requiresReauthentication ? 401 : 403, {
          code: recovery.requiresReauthentication ? "UNAUTHENTICATED" : "FORBIDDEN",
          message: "관리자 로그인과 권한을 확인해주세요.",
        });
      }
      return saveLyrics({ id, input });
    },
    [canManage, recovery.requiresReauthentication, saveLyrics],
  );

  return (
    <>
      <AdminReauthenticationNotice recovery={recovery} />
      {!consolePolicy.canManage(ability) && !recovery.requiresReauthentication && (
        <p role="alert">관리 권한이 없습니다. 작성 중인 내용은 이 화면에 유지됩니다.</p>
      )}
      <fieldset disabled={!canManage} className="h-full min-w-0 border-0 p-0">
        <LazyLyricsEditor
          key={song.id}
          song={song}
          returnTo={returnTo ?? getEditorReturnTarget(undefined, song.id, "song")}
          saveSongData={saveSongData}
          accountId={accountId}
          disabled={!canManage}
          waveformImport={{ videoId: song.youtubeId, onError: recovery.handleMutationError }}
        />
      </fieldset>
    </>
  );
}
