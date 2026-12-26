import { parseArgs } from "node:util";
import { entityIdSchema } from "@oioi-bwg/contracts/entity-id";
import { getDatabase } from "@oioi-bwg/server/db";
import { consoleAuthCutover } from "@oioi-bwg/server/services/console-auth-cutover-service";
import { operatorFailure, verifyOperatorDatabaseTarget } from "./console-mfa-execution";
import {
  OperatorError,
  readOperatorConfiguration,
  verifyOperatorReason,
} from "./console-mfa-operator-policy";

async function main() {
  const string = { type: "string" } as const;
  const { values, tokens } = parseArgs({
    tokens: true,
    options: {
      config: string,
      "organization-id": string,
      mode: string,
      apply: { type: "boolean" },
      "all-console": { type: "boolean" },
      confirm: string,
      "reason-file": string,
    },
  });
  const { config, mode, apply, confirm, "reason-file": reason, "all-console": all } = values;
  const organization = entityIdSchema.safeParse(values["organization-id"]);
  if (
    !config ||
    !organization.success ||
    (mode !== "cutover" && mode !== "abort") ||
    tokens.length !== Object.keys(values).length ||
    (apply
      ? !all || !reason || !confirm || !/^[0-9a-f]{64}$/.test(confirm)
      : all || reason !== undefined || confirm !== undefined)
  )
    throw new OperatorError("INVALID_REQUEST");
  if (reason) verifyOperatorReason(reason);
  const { databaseUrl, ...database } = readOperatorConfiguration(config);
  process.env.DATABASE_URL = databaseUrl;
  const db = getDatabase();
  try {
    await verifyOperatorDatabaseTarget(db, database);
    const result = await consoleAuthCutover(db, {
      organizationId: organization.data,
      operatorUid: process.getuid!(),
      mode,
      database,
      confirmation: confirm,
    });
    if (!result.success) process.exitCode = 1;
    console.log(JSON.stringify(result));
  } finally {
    await db.$client.end();
  }
}

main().catch((error: unknown) => {
  console.error(JSON.stringify({ success: false, code: operatorFailure(error) }));
  process.exitCode = 1;
});
