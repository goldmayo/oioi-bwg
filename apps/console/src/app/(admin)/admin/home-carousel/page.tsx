import { getAdminHomeCarousel } from "@oioi-bwg/server/services/home-carousel-service";
import { dehydrate, HydrationBoundary } from "@tanstack/react-query";

import { homeCarouselQueryKeys } from "@/entities/home-carousel";

import { getAdminPageContext, rethrowAdminPageError } from "@/server/auth/admin-page-context";
import { getRequestAuthorization } from "@/server/auth/request-context";

import { getQueryClient } from "@/shared/api/query/get-query-client";

import { HomeCarouselEditor } from "./_ui/home-carousel-editor";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default async function HomeCarouselPage() {
  const context = await getAdminPageContext("homeCarousel");
  const data = await getAdminHomeCarousel(context).catch(async (error: unknown) =>
    rethrowAdminPageError(error, await getRequestAuthorization()),
  );
  const client = getQueryClient();
  client.setQueryData(homeCarouselQueryKeys.admin(), data);
  return (
    <div className="min-w-0 p-4 md:px-5 md:py-4">
      <HydrationBoundary state={dehydrate(client)}>
        <HomeCarouselEditor
          access={{
            canUpdate: context.ability.can("update", "HomeCarousel"),
            canUpload: context.ability.can("upload", "HomeCarousel"),
            canPublish: context.ability.can("publish", "HomeCarousel"),
            canUnpublish: context.ability.can("unpublish", "HomeCarousel"),
          }}
        />
      </HydrationBoundary>
    </div>
  );
}
