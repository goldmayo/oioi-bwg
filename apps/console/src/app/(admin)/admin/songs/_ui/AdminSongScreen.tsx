"use client";

import { consolePolicy } from "@oioi-bwg/authorization";

import {
  AdminReauthenticationNotice,
  useAdminReauthentication,
  useConsoleAbility,
} from "@/features/auth";
import { SongScreen } from "@/features/manage-song";

/** 인가·재인증을 app에서 조합해 기능 slice 사이의 의존을 만들지 않는다. */
export function AdminSongScreen({
  id,
  mode,
  returnTo,
}: {
  id?: string;
  returnTo: string;
  mode: "view" | "edit" | "create";
}) {
  const ability = useConsoleAbility();
  const recovery = useAdminReauthentication();
  return (
    <SongScreen
      id={id}
      mode={mode}
      returnTo={returnTo}
      canManage={consolePolicy.canManage(ability) && !recovery.requiresReauthentication}
      submissionNotice={<AdminReauthenticationNotice recovery={recovery} />}
      onMutationError={recovery.handleMutationError}
    />
  );
}
