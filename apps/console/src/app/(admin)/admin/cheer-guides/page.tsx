import { Suspense } from "react";
import { listAdminCheerGuides } from "@oioi-bwg/server/services/cheer-guide-service";
import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { NuqsAdapter } from "nuqs/adapters/next/app";

import { cheerGuideQueryKeys } from "@/entities/cheer-guide";

import { getAdminPageContext, rethrowAdminPageError } from "@/server/auth/admin-page-context";
import { getRequestAuthorization } from "@/server/auth/request-context";

import { getQueryClient } from "@/shared/api/query/get-query-client";

import { AdminListSession } from "../_ui/AdminListSession";

import { AdminGuideList } from "./_ui/AdminGuideList";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };
export default async function AdminCheerGuidesPage() {
  const context = await getAdminPageContext();
  const list = await listAdminCheerGuides(context).catch(async (error: unknown) =>
    rethrowAdminPageError(error, await getRequestAuthorization()),
  );
  const client = getQueryClient();
  client.setQueryData(cheerGuideQueryKeys.adminList(), list);
  return (
    <div className="min-w-0 p-4 md:px-5 md:py-4">
      <div className="w-full">
        <HydrationBoundary state={dehydrate(client)}>
          <Suspense fallback={<p role="status">응원법을 불러오는 중입니다.</p>}>
            <NuqsAdapter>
              <AdminListSession>
                <AdminGuideList />
              </AdminListSession>
            </NuqsAdapter>
          </Suspense>
        </HydrationBoundary>
      </div>
    </div>
  );
}
