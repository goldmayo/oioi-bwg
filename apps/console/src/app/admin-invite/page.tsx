import { notFound } from "next/navigation";
import { connection } from "next/server";

import { adminAccessEnabled } from "@/server/auth/admin-access";

import { AdminInviteForm } from "./_ui/admin-invite-form";

export default async function AdminInvitePage() {
  await connection();
  if (!adminAccessEnabled()) notFound();
  return (
    <main className="bg-background flex min-h-screen items-center justify-center p-4">
      <AdminInviteForm />
    </main>
  );
}
