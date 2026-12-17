"use client";

import type { ReactNode } from "react";

import type { WorkspaceAccess } from "../_config/admin-navigation";
import { AdminLocationProvider, useAdminNavigation } from "../_model/admin-location";

import { AdminBreadcrumbs } from "./admin-breadcrumbs";
import { AdminLogoutAction } from "./admin-logout-action";
import { AdminShell } from "./admin-shell";
import AdminSidebar from "./admin-sidebar";
import { NotificationBell } from "./notification-bell";
import { ThemeToggle } from "./theme-toggle";

type WorkspaceProps = { children: ReactNode; access: WorkspaceAccess };

function Workspace({ children, access }: WorkspaceProps) {
  const { backLink, breadcrumbs, section } = useAdminNavigation();
  return (
    <AdminShell
      canManage={access.canManage}
      navigation={<AdminSidebar access={access} activeHref={section?.href} />}
      breadcrumbs={
        <AdminBreadcrumbs
          items={access.canManage ? breadcrumbs : breadcrumbs.slice(-1)}
          backLink={access.canManage ? backLink : undefined}
        />
      }
      headerActions={
        <>
          <ThemeToggle />
          {access.canManage && <NotificationBell />}
        </>
      }
      sidebarFooter={<AdminLogoutAction consoleSession={access.consoleSession} />}
    >
      {children}
    </AdminShell>
  );
}

export function AdminWorkspace(props: WorkspaceProps) {
  return (
    <AdminLocationProvider>
      <Workspace {...props} />
    </AdminLocationProvider>
  );
}
