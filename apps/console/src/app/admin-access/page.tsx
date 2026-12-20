import { notFound } from "next/navigation";
import { connection } from "next/server";

import { adminAccessEnabled } from "@/server/auth/admin-access";

import { isConsoleOperatorEnabled } from "@/shared/config/console-runtime";

import { AdminAccessForm } from "./_ui/admin-access-form";

export default async function AdminAccessPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  await connection();
  if (!adminAccessEnabled()) notFound();
  return (
    <main className="bg-background flex min-h-screen items-center justify-center p-4">
      <AdminAccessForm
        operator={(await searchParams).next === "operator" && isConsoleOperatorEnabled()}
      />
    </main>
  );
}
