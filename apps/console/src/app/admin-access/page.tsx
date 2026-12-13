import { notFound } from "next/navigation";
import { connection } from "next/server";

import { adminAccessEnabled } from "@/server/auth/admin-access";

import { AdminAccessForm } from "./_ui/admin-access-form";

export default async function AdminAccessPage() {
  await connection();
  if (!adminAccessEnabled()) notFound();
  return (
    <main className="bg-background flex min-h-screen items-center justify-center p-4">
      <AdminAccessForm />
    </main>
  );
}
