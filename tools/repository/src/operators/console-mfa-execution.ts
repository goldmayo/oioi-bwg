import { getDatabase } from "@oioi-bwg/server/db";
import {
  changeConsoleAccountAccess,
  resetConsoleMfa,
} from "@oioi-bwg/server/services/console-mfa-revocation-service";

import { OperatorError, parseOperatorArguments } from "./console-mfa-operator-policy";
import { verifyOperatorDatabaseTarget } from "./console-database-target";

export async function executeHostAccess(input: unknown, serverStartedAt: string) {
  if (
    process.env.CONSOLE_AUTH_MODE !== "disabled" ||
    process.env.CONSOLE_MFA_ENROLLMENT_ENABLED !== "false"
  )
    throw new OperatorError("INVALID_REQUEST");
  const { executeAccess } = await import("./console-oci-access");
  const target = { name: "oioibawige", role: "oioi_app", serverStartedAt };
  const db = getDatabase();
  try {
    return await executeAccess(db, target, input);
  } finally {
    await db.$client.end();
  }
}

export async function executeOperatorRequest(
  request: ReturnType<typeof parseOperatorArguments>,
  config: { databaseUrl: string; name: string; role: string; serverStartedAt: string },
) {
  process.env.DATABASE_URL = config.databaseUrl;
  const database = getDatabase();
  try {
    await verifyOperatorDatabaseTarget(database, config);
    const result =
      request.command === "mfa-reset"
        ? await resetConsoleMfa(request.accountId, request.version)
        : await changeConsoleAccountAccess(
            request.accountId,
            { ...request.expected, version: request.version },
            request.next,
          );
    return {
      success: true,
      command: request.command,
      ...result,
      ...(request.command === "account-access"
        ? { previousRole: request.expected.role, previousStatus: request.expected.status }
        : {}),
    };
  } finally {
    await database.$client.end();
  }
}

export { operatorFailure } from "./console-mfa-operator-policy";

export { verifyOperatorDatabaseTarget };
