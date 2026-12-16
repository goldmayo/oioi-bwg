import { notFound } from "next/navigation";
import { connection } from "next/server";

import { adminAccessEnabled } from "@/server/auth/admin-access";

import { AdminRecoveryForm } from "./_ui/admin-recovery-form";

export default async function AdminRecoveryPage() {
  await connection();
  if (!adminAccessEnabled()) notFound();
  return (
    <main className="bg-background flex min-h-screen items-center justify-center p-4">
      <AdminRecoveryForm />
    </main>
  );
}
