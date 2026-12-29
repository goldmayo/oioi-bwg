import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";

import { albumQueries } from "@/entities/album/api";
import { cheerGuideQueryKeys } from "@/entities/cheer-guide";
import { type AdminSongSummary, songQueryKeys } from "@/entities/song";
import { songMutations, songQueries } from "@/entities/song/api";

import { adminLinks } from "@/shared/config/admin-routes";

import { savedLyricsMessage } from "../lib/song-lyrics-impact";

import { type SongEditValues, toAdminSongUpdate } from "./schemas";
import { withSongList } from "./song-list-search-params";

export function useSongScreen({
  returnTo,
  id,
  canManage,
  onMutationError,
}: {
  id?: string;
  returnTo?: string;
  canManage: boolean;
  onMutationError?: (error: unknown) => void;
}) {
  const client = useQueryClient();
  const receipt = useRef<{ id: string; lyrics?: string } | null>(null);
  const [confirmation, setConfirmation] = useState<string>();
  const information = useQuery({
    ...songQueries.adminInformation(id ?? ""),
    enabled: canManage && !!id,
  });
  const {
    data: { items: albums },
  } = useSuspenseQuery({
    ...albumQueries.adminList(),
    refetchOnWindowFocus: canManage,
    refetchOnReconnect: canManage,
  });
  const create = useMutation({ ...songMutations.create(), onError: onMutationError });
  const update = useMutation({ ...songMutations.update(), onError: onMutationError });
  async function submit(values: SongEditValues, guideWrite?: AdminSongSummary["guideWrite"]) {
    const result = id
      ? await update.mutateAsync({ id, input: { ...toAdminSongUpdate(values), guideWrite } })
      : await create.mutateAsync({ ...values, lrcText: values.lrcText ?? "" });
    receipt.current = {
      id: result.id,
      lyrics:
        id && values.lrcText?.trim() && information.data
          ? savedLyricsMessage({ ...information.data, guideWrite }, result.guideWrite)
          : undefined,
    };
    // 재조회 실패가 저장 성공을 실패로 바꾸거나 재제출을 유도하지 않게 한다.
    void client.invalidateQueries({ queryKey: songQueryKeys.adminList() });
    void client.invalidateQueries({ queryKey: cheerGuideQueryKeys.adminList() });
    void client.invalidateQueries({
      queryKey: songQueryKeys.adminInformation(result.id),
      refetchType: "none",
    });
  }
  return {
    information,
    albums,
    submit,
    confirmation,
    saved: () => {
      const result = receipt.current;
      if (!result) return;
      const goToSong = () =>
        window.location.replace(withSongList(adminLinks.song(result.id), returnTo));
      if (!id) return goToSong();
      setConfirmation(result.lyrics ?? "곡 정보를 저장했습니다.");
      void information.refetch().then(({ isSuccess }) => {
        if (isSuccess && !result.lyrics) goToSong();
      });
    },
  };
}
