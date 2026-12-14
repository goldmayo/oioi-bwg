import { notFound } from "next/navigation";
import { connection } from "next/server";

import { adminAccessEnabled } from "@/server/auth/admin-access";

import { AdminAccounts } from "./_ui/AdminAccounts";

export default async function AdminAccountsPage() {
  await connection();
  if (!adminAccessEnabled()) notFound();
  return <AdminAccounts />;
}
