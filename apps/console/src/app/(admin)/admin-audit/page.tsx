import { requireAuditAccess } from "@oioi-bwg/server/services/console-access-audit";
import { connection } from "next/server";

import { rethrowAdminPageError } from "@/server/auth/admin-page-context";
import { getRequestAuthorization } from "@/server/auth/request-context";

import { AuditHistory } from "./_ui/AuditHistory";

export default async function AdminAuditPage() {
  await connection();
  const authorization = await getRequestAuthorization().catch(rethrowAdminPageError);
  await requireAuditAccess(authorization.context).catch((error: unknown) =>
    rethrowAdminPageError(error, authorization),
  );
  return <AuditHistory />;
}
