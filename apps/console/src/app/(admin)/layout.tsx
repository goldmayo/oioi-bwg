import { ReactNode } from "react";
import { consolePolicy, homeCarouselPolicy } from "@oioi-bwg/authorization";
import { consoleAbilityResponseSchema } from "@oioi-bwg/contracts/authorization";

import { ConsoleSessionBoundary } from "@/features/auth";

import { getAdminWorkspaceAuthorization } from "@/server/auth/admin-page-context";
import { getPushConfig } from "@/server/notifications/config";

import { NavigationConfirmationProvider } from "@/shared/model/navigation-confirmation";

import { AdminWorkspace } from "./_ui/admin-workspace";
import { NotificationProvider } from "./_ui/notification-provider";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const {
    context: { user, ability },
    consoleSession,
  } = await getAdminWorkspaceAuthorization();
  const canManage = consolePolicy.canManage(ability);
  const canViewCarousel = homeCarouselPolicy.canView(ability);
  const workspace = (
    <AdminWorkspace access={{ canManage, canViewCarousel, consoleSession: !!consoleSession }}>
      {children}
    </AdminWorkspace>
  );

  return (
    <ConsoleSessionBoundary
      initial={consoleAbilityResponseSchema.parse({ accountId: user.id, rules: ability.rules })}
      linked={!!consoleSession}
    >
      <NavigationConfirmationProvider>
        {canManage ? (
          <NotificationProvider accountId={user.id} config={getPushConfig()}>
            {workspace}
          </NotificationProvider>
        ) : (
          workspace
        )}
      </NavigationConfirmationProvider>
    </ConsoleSessionBoundary>
  );
}
