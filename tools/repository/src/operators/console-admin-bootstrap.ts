import { getDatabase } from "@oioi-bwg/server/db";
import { bootstrapConsoleAdminCredential } from "@oioi-bwg/server/services/console-admin-bootstrap-service";

import { operatorFailure, verifyOperatorDatabaseTarget } from "./console-mfa-execution";
import {
  parseOperatorArguments,
  readOperatorConfiguration,
  verifyOperatorReason,
} from "./console-mfa-operator-policy";

import { hiddenLine } from "./hidden-line";

async function main() {
  const request = parseOperatorArguments(["mfa-reset", ...process.argv.slice(2)]);
  const config = readOperatorConfiguration(request.config);
  verifyOperatorReason(request.reasonFile);
  if (!process.stdin.isTTY) throw new Error("TTY_REQUIRED");
  process.env.DATABASE_URL = config.databaseUrl;
  const database = getDatabase();
  try {
    await verifyOperatorDatabaseTarget(database, config);
    const email = await hiddenLine("Console email (hidden): ");
    const password = await hiddenLine("New Console password (hidden): ");
    if (password !== (await hiddenLine("Confirm password (hidden): "))) throw new Error("MISMATCH");
    const result = await bootstrapConsoleAdminCredential(
      request.accountId,
      request.version,
      email,
      password,
    );
    return { success: true, ...result };
  } finally {
    await database.$client.end();
  }
}

main()
  .then((result) => console.log(JSON.stringify(result)))
  .catch((error: unknown) => {
    console.error(JSON.stringify({ success: false, code: operatorFailure(error) }));
    process.exitCode = 1;
  });
