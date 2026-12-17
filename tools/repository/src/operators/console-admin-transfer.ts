import { parseArgs } from "node:util";
import { z } from "zod";

import { parseAdminMfaKey } from "@oioi-bwg/server/auth/admin-mfa-crypto";
import { getDatabase } from "@oioi-bwg/server/db";

import { verifyOperatorDatabaseTarget, operatorFailure } from "./console-mfa-execution";
import {
  OperatorError,
  readOperatorConfiguration,
  readProtectedOperatorFile,
  verifyOperatorReason,
} from "./console-mfa-operator-policy";
import { hiddenLine } from "./hidden-line";
import { executeTransfer, transferPlanSchema } from "./console-transfer-execution";

function readRequest() {
  const string = { type: "string" } as const;
  const { values, tokens } = parseArgs({
    tokens: true,
    options: {
      config: string,
      plan: string,
      keys: string,
      apply: { type: "boolean" },
      confirm: string,
      "reason-file": string,
    },
  });
  const { config, plan, keys, apply = false, confirm, "reason-file": reason } = values;
  if (
    !config ||
    !plan ||
    !keys ||
    tokens.length !== Object.keys(values).length ||
    (apply ? !confirm || !reason : confirm !== undefined || reason !== undefined)
  )
    throw new OperatorError("INVALID_REQUEST");
  const target = readOperatorConfiguration(config);
  if (reason) verifyOperatorReason(reason);
  const batch = transferPlanSchema.parse(JSON.parse(readProtectedOperatorFile(plan)));
  const { sourceKey, targetKey } = z
    .strictObject({ sourceKey: z.string(), targetKey: z.string() })
    .parse(JSON.parse(readProtectedOperatorFile(keys)));
  return { target, batch, confirm, keys: { sourceKey: parseAdminMfaKey(sourceKey), targetKey } };
}

async function main() {
  const { target, batch, confirm, keys } = readRequest();
  process.env.DATABASE_URL = target.databaseUrl;
  const db = getDatabase();
  try {
    await verifyOperatorDatabaseTarget(db, target);
    return await executeTransfer(
      db,
      target,
      batch,
      keys,
      async () => ({
        email: await hiddenLine("Console email (hidden): "),
        password: await hiddenLine("Console password (hidden): "),
        otp: await hiddenLine("Console TOTP (hidden): "),
      }),
      confirm,
    );
  } finally {
    await db.$client.end();
  }
}

main()
  .then((result) => {
    if (!result.success) process.exitCode = 1;
    console.log(JSON.stringify(result));
  })
  .catch((error: unknown) => {
    console.error(JSON.stringify({ success: false, code: operatorFailure(error) }));
    process.exitCode = 1;
  });
