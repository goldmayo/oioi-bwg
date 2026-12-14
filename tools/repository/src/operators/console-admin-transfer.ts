import { createHmac } from "node:crypto";
import { parseArgs } from "node:util";
import { z } from "zod";

import { entityIdSchema } from "@oioi-bwg/contracts/entity-id";
import { parseAdminMfaKey } from "@oioi-bwg/server/auth/admin-mfa-crypto";
import { getDatabase } from "@oioi-bwg/server/db";
import {
  preflightConsoleAdmin,
  transferConsoleAdmin,
  TransferError,
} from "@oioi-bwg/server/services/console-auth-transfer-service";
import { authenticateConsoleMfa } from "@oioi-bwg/server/services/console-mfa-service";

import { verifyOperatorDatabaseTarget, operatorFailure } from "./console-mfa-execution";
import {
  OperatorError,
  readOperatorConfiguration,
  readProtectedOperatorFile,
  verifyOperatorReason,
} from "./console-mfa-operator-policy";
import { hiddenLine } from "./hidden-line";

const version = z.int().positive().max(2147483647);
const planSchema = z.strictObject({
  operatorId: entityIdSchema,
  operatorVersion: version,
  requestId: entityIdSchema,
  assignments: z
    .array(
      z.strictObject({
        accountId: entityIdSchema,
        organizationId: entityIdSchema,
        roleId: entityIdSchema,
        role: z.string().min(1),
        mfaVersion: version,
      }),
    )
    .nonempty(),
});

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
  const batch = planSchema.parse(JSON.parse(readProtectedOperatorFile(plan)));
  if (new Set(batch.assignments.map((a) => a.accountId)).size !== batch.assignments.length)
    throw new OperatorError("DUPLICATE_ACCOUNT");
  const { sourceKey, targetKey } = z
    .strictObject({ sourceKey: z.string(), targetKey: z.string() })
    .parse(JSON.parse(readProtectedOperatorFile(keys)));
  const source = parseAdminMfaKey(sourceKey);
  if (source.equals(parseAdminMfaKey(targetKey))) throw new OperatorError("INVALID_KEYS");
  const digest = createHmac("sha256", source)
    .update(
      JSON.stringify([
        "console-transfer-v1",
        target.name,
        target.role,
        target.serverStartedAt,
        batch,
        targetKey,
      ]),
    )
    .digest("hex");
  if (apply && digest !== confirm) throw new OperatorError("CONFIRMATION_MISMATCH");
  return { apply, target, batch, digest, keys: { sourceKey: source, targetKey } };
}

async function checkBatch(
  batch: z.infer<typeof planSchema>,
  keys: Parameters<typeof preflightConsoleAdmin>[1],
) {
  const { operatorId, operatorVersion, requestId, assignments } = batch;
  const issues = new Map<string, number>();
  const pending = [];
  let skipped = 0;
  for (const row of assignments) {
    const assignment = { ...row, requestId, operatorId, operatorVersion };
    try {
      if ((await preflightConsoleAdmin(assignment, keys)) === "skipped") skipped++;
      else pending.push(assignment);
    } catch (error) {
      if (!(error instanceof TransferError)) throw error;
      issues.set(error.message, (issues.get(error.message) ?? 0) + 1);
    }
  }
  return { pending, issues, skipped };
}

async function main() {
  const { apply, target, batch, digest, keys } = readRequest();
  const { operatorId, operatorVersion, assignments } = batch;
  process.env.DATABASE_URL = target.databaseUrl;
  const db = getDatabase();
  try {
    await verifyOperatorDatabaseTarget(db, target);
    const [permissions] = await db.$client`select
      has_table_privilege(current_user,'public.console_auth_transfer','SELECT') and
      has_table_privilege(current_user,'public.console_auth_transfer','INSERT') and
      not has_table_privilege(current_user,'public.console_auth_transfer','UPDATE,DELETE,TRUNCATE') as valid`;
    if (!permissions?.valid) throw new OperatorError("DATABASE_TARGET_REJECTED");
    const { pending, issues, skipped: existing } = await checkBatch(batch, keys);
    let skipped = existing;
    const summary = { total: assignments.length, skipped, ready: pending.length };
    if (issues.size) {
      process.exitCode = 1;
      return { success: false, ...summary, transferred: 0, issues: Object.fromEntries(issues) };
    }
    if (!apply) return { success: true, ...summary, confirm: digest };
    let transferred = 0;
    if (pending.length) {
      const actor = await authenticateConsoleMfa(
        await hiddenLine("Console email (hidden): "),
        await hiddenLine("Console password (hidden): "),
        await hiddenLine("Console TOTP (hidden): "),
        keys.sourceKey,
      );
      if (actor?.id !== operatorId || actor.mfaVersion !== operatorVersion)
        throw new OperatorError("OPERATOR_REJECTED");
      for (const assignment of pending) {
        try {
          if ((await transferConsoleAdmin(assignment, keys)) === "transferred") transferred++;
          else skipped++;
        } catch (error) {
          process.exitCode = 1;
          return {
            success: false,
            total: assignments.length,
            transferred,
            skipped,
            code: error instanceof TransferError ? error.message : operatorFailure(error),
          };
        }
      }
    }
    return { success: true, total: assignments.length, skipped, transferred };
  } finally {
    await db.$client.end();
  }
}

main()
  .then((result) => console.log(JSON.stringify(result)))
  .catch((error: unknown) => {
    console.error(JSON.stringify({ success: false, code: operatorFailure(error) }));
    process.exitCode = 1;
  });
