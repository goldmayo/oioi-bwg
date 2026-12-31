import { useMutation, useQueryClient } from "@tanstack/react-query";

import type { AdminAlbumSummary } from "@/entities/album";
import { albumQueryKeys } from "@/entities/album";
import { albumMutations } from "@/entities/album/api";
import { cheerGuideQueryKeys } from "@/entities/cheer-guide";
import { songQueryKeys } from "@/entities/song";

import { adminPaths } from "@/shared/config/admin-routes";

import type { AlbumFormValues } from "./schemas";

export function useAlbumScreen(
  album: AdminAlbumSummary | undefined,
  onMutationError?: (error: unknown) => void,
  returnTo: string = adminPaths.albumList,
) {
  const queryClient = useQueryClient();
  const create = useMutation({ ...albumMutations.create(), onError: onMutationError });
  const update = useMutation({ ...albumMutations.update(), onError: onMutationError });
  return {
    submit: async (values: AlbumFormValues) => {
      const input = { ...values, releaseDate: values.releaseDate || null };
      const result = album
        ? await update.mutateAsync({ id: album.id, input })
        : await create.mutateAsync(input);
      const lists = [
        albumQueryKeys.adminList(),
        ...(album && result.name !== album.name
          ? [songQueryKeys.adminList(), cheerGuideQueryKeys.adminList()]
          : []),
      ];
      // 등록·수정은 이미 완료됐다. 조회 실패로 같은 저장을 다시 요청하지 않는다.
      const refreshed = await Promise.allSettled(
        lists.map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }, { throwOnError: true }),
        ),
      );
      if (refreshed.some(({ status }) => status === "rejected")) return "refresh-failed" as const;
    },
    saved: () => window.location.replace(returnTo),
  };
}
