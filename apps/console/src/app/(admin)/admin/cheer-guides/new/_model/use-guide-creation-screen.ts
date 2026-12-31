import { consolePolicy } from "@oioi-bwg/authorization";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useAdminReauthentication, useConsoleAbility } from "@/features/auth";

import { cheerGuideMutations, cheerGuideQueryKeys } from "@/entities/cheer-guide";
import { songQueryKeys } from "@/entities/song";
import { songQueries } from "@/entities/song/api";

import { adminLinks, adminPaths } from "@/shared/config/admin-routes";

import type { GuideCreationValues } from "../_lib/guide-creation-form";

export function useGuideCreationScreen(
  initialSongId?: string,
  returnTo: string = adminPaths.guideList,
) {
  const client = useQueryClient();
  const ability = useConsoleAbility();
  const recovery = useAdminReauthentication();
  const canManage = consolePolicy.canManage(ability) && !recovery.requiresReauthentication;
  const songs = useQuery({ ...songQueries.adminList(), enabled: canManage });
  const creation = useMutation({
    ...cheerGuideMutations.create(),
    onError: recovery.handleMutationError,
    onSuccess: (_result, input) => {
      void client.invalidateQueries({ queryKey: cheerGuideQueryKeys.adminList() });
      void client.invalidateQueries({ queryKey: songQueryKeys.adminInformation(input.songId) });
    },
  });
  return {
    songs,
    recovery,
    canSubmit: canManage && songs.isSuccess,
    submit: async (input: GuideCreationValues) => {
      await creation.mutateAsync(input);
    },
    saved: () => window.location.replace(returnTo),
    cancel: () =>
      window.location.assign(initialSongId ? adminLinks.songEdit(initialSongId) : returnTo),
  };
}
