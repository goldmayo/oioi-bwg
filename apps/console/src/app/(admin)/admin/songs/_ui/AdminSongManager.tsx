"use client";

import { consolePolicy } from "@oioi-bwg/authorization";

import {
  AdminReauthenticationNotice,
  useAdminReauthentication,
  useConsoleAbility,
} from "@/features/auth";
import { SongManagerClient } from "@/features/manage-song";

/** 관리 권한과 재인증 안내를 조합하며 열린 폼의 초안을 보존한다. */
export function AdminSongManager() {
  const ability = useConsoleAbility();

  const recovery = useAdminReauthentication();
  return (
    <>
      <AdminReauthenticationNotice recovery={recovery} />
      <SongManagerClient
        canManage={consolePolicy.canManage(ability) && !recovery.requiresReauthentication}
        submissionNotice={<AdminReauthenticationNotice recovery={recovery} />}
        onMutationError={recovery.handleMutationError}
      />
    </>
  );
}
