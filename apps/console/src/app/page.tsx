import { forbidden, redirect } from "next/navigation";
import { connection } from "next/server";

import { rethrowAdminPageError } from "@/server/auth/admin-page-context";
import { getRequestContext } from "@/server/auth/request-context";

import {
  getLocalConsoleSessionConfig,
  isConsoleOperatorEnabled,
} from "@/shared/config/console-runtime";

export default async function ConsolePage() {
  await connection();
  if (!getLocalConsoleSessionConfig()) redirect("/admin");
  const { user, ability } = await getRequestContext().catch(rethrowAdminPageError);
  if (!user) redirect("/admin-access");
  if (ability.can("manage", "all")) redirect("/admin");
  if (ability.can("read", "HomeCarousel")) redirect("/admin/home-carousel");
  if (
    isConsoleOperatorEnabled() &&
    ability.can("read", "WaveformSource") &&
    ability.can("register", "WaveformSource")
  )
    redirect("/operator-connect");
  forbidden();
}
