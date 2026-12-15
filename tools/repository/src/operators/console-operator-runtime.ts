import type { getDatabase } from "@oioi-bwg/server/db";
import { AppError } from "@oioi-bwg/server/errors/app-error";
import { OperatorError } from "./console-mfa-operator-policy";

export function operatorFailure(error: unknown) {
  return error instanceof OperatorError
    ? error.code
    : error instanceof AppError && error.code === "FORBIDDEN"
      ? "STATE_CHANGED"
      : "OPERATION_FAILED";
}

export async function verifyOperatorDatabaseTarget(
  database: ReturnType<typeof getDatabase>,
  config: { name: string; role: string; serverStartedAt: string },
) {
  const [identity] = await database.$client`select current_database() as name, current_user as role,
      extract(epoch from pg_catalog.pg_postmaster_start_time())::text as started,
      current_setting('server_version_num')::integer / 10000 as major,
      rolsuper or rolcreatedb or rolcreaterole or rolreplication or rolbypassrls as privileged,
      pg_catalog.pg_has_role(current_user, (select relowner from pg_class where oid='public.admin_mfa'::regclass), 'MEMBER') as owner
      from pg_roles where rolname=current_user`;
  if (
    !identity ||
    identity.name !== config.name ||
    identity.role !== config.role ||
    identity.started !== config.serverStartedAt ||
    identity.major !== 17 ||
    identity.privileged ||
    identity.owner
  )
    throw new OperatorError("DATABASE_TARGET_REJECTED");
}
