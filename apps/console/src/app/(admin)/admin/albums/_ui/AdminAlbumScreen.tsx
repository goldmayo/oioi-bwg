"use client";

import { consolePolicy } from "@oioi-bwg/authorization";

import {
  AdminReauthenticationNotice,
  useAdminReauthentication,
  useConsoleAbility,
} from "@/features/auth";
import { AlbumScreen } from "@/features/manage-album";

import type { AdminAlbumSummary } from "@/entities/album";

import { uploadAlbumImageAction } from "../_lib/upload-album-image-action";

export function AdminAlbumScreen({
  album,
  returnTo,
}: {
  album?: AdminAlbumSummary;
  returnTo?: string;
}) {
  const ability = useConsoleAbility();
  const recovery = useAdminReauthentication();
  return (
    <AlbumScreen
      album={album}
      returnTo={returnTo}
      canManage={consolePolicy.canManage(ability) && !recovery.requiresReauthentication}
      onUploadImage={async (file) => {
        const result = await uploadAlbumImageAction(file);
        if (result.code === "UNAUTHENTICATED" || result.code === "FORBIDDEN")
          recovery.handleActionRejection(result.code);
        return result;
      }}
      onMutationError={recovery.handleMutationError}
      submissionNotice={<AdminReauthenticationNotice recovery={recovery} />}
    />
  );
}
