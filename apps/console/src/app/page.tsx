import { waveformPolicy } from "@oioi-bwg/authorization";
import { forbidden, redirect } from "next/navigation";
import { connection } from "next/server";

import { getWorkspaceHome, rethrowAdminPageError } from "@/server/auth/admin-page-context";
import { getRequestContext } from "@/server/auth/request-context";

import { getConsoleSessionConfig, isConsoleOperatorEnabled } from "@/shared/config/console-runtime";

export default async function ConsolePage() {
  await connection();
  if (!getConsoleSessionConfig()) redirect("/admin");
  const { user, ability } = await getRequestContext().catch(rethrowAdminPageError);
  if (!user) redirect("/admin-access");
  const home = getWorkspaceHome(ability);
  if (home) redirect(home);
  if (isConsoleOperatorEnabled() && waveformPolicy.canApproveOperator(ability))
    redirect("/operator-connect");
  forbidden();
}
