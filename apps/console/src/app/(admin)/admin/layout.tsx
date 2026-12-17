import { ReactNode } from "react";

import { getAdminWorkspaceAuthorization } from "@/server/auth/admin-page-context";
import { getPushConfig } from "@/server/notifications/config";

import { isConsoleOperatorEnabled } from "@/shared/config/console-runtime";
import { NavigationConfirmationProvider } from "@/shared/model/navigation-confirmation";

import { AdminWorkspace } from "./_ui/admin-workspace";
import { NotificationProvider } from "./_ui/notification-provider";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const {
    context: { user, ability },
    consoleSession,
  } = await getAdminWorkspaceAuthorization();
  const canManage = ability.can("manage", "all");
  const workspace = (
    <AdminWorkspace
      access={{
        canManage,
        consoleSession: !!consoleSession,
        canUseOperator:
          !!consoleSession &&
          isConsoleOperatorEnabled() &&
          ability.can("read", "WaveformSource") &&
          ability.can("register", "WaveformSource"),
      }}
    >
      {children}
    </AdminWorkspace>
  );

  return (
    <NavigationConfirmationProvider key={user.id}>
      {canManage ? (
        <NotificationProvider accountId={user.id} config={getPushConfig()}>
          {workspace}
        </NotificationProvider>
      ) : (
        workspace
      )}
    </NavigationConfirmationProvider>
  );
}
