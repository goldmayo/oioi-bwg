"use client";

import { homeCarouselPolicy } from "@oioi-bwg/authorization";

import {
  AdminReauthenticationNotice,
  useAdminReauthentication,
  useConsoleAbility,
} from "@/features/auth";

import { HomeCarouselEditor } from "./home-carousel-editor";

export function HomeCarouselScreen() {
  const ability = useConsoleAbility();
  const recovery = useAdminReauthentication();
  const canView = homeCarouselPolicy.canView(ability) && !recovery.requiresReauthentication;
  return (
    <>
      <AdminReauthenticationNotice recovery={recovery} />
      <HomeCarouselEditor
        access={{
          canView,
          canSaveDraft: canView && homeCarouselPolicy.canSaveDraft(ability),
          canUploadImage: canView && homeCarouselPolicy.canUploadImage(ability),
          canReplaceDraftImage: canView && homeCarouselPolicy.canReplaceDraftImage(ability),
          canPublish: canView && homeCarouselPolicy.canPublish(ability),
          canUnpublish: canView && homeCarouselPolicy.canUnpublish(ability),
        }}
        onMutationError={recovery.handleMutationError}
      />
    </>
  );
}
