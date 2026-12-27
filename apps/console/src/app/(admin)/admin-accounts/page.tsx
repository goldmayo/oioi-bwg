import { notFound } from "next/navigation";
import { connection } from "next/server";

import { adminAccessEnabled } from "@/server/auth/admin-access";
import { getAdminPageContext } from "@/server/auth/admin-page-context";

import { AdminAccounts } from "./_ui/AdminAccounts";

export default async function AdminAccountsPage() {
  await connection();
  if (!adminAccessEnabled()) notFound();
  await getAdminPageContext("accounts");
  return <AdminAccounts />;
}
