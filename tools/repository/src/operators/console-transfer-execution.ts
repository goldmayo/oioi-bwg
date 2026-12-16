import { createHmac } from "node:crypto";
import { z } from "zod";

import { entityIdSchema } from "@oioi-bwg/contracts/entity-id";
import { parseAdminMfaKey } from "@oioi-bwg/server/auth/admin-mfa-crypto";
import type { getDatabase } from "@oioi-bwg/server/db";
import {
  preflightConsoleAdmin,
  transferConsoleAdmin,
  TransferError,
} from "@oioi-bwg/server/services/console-auth-transfer-service";
import { authenticateConsoleMfa } from "@oioi-bwg/server/services/console-mfa-service";

import { OperatorError } from "./console-mfa-operator-policy";
import { operatorFailure } from "./console-operator-runtime";

const version = z.int().positive().max(2147483647);
export const transferPlanSchema = z
  .strictObject({
    operatorId: entityIdSchema,
    operatorVersion: version,
    requestId: entityIdSchema,
    assignments: z
      .array(
        z.strictObject({
          accountId: entityIdSchema,
          organizationId: entityIdSchema,
          roleId: entityIdSchema.nullable(),
          role: z.string().min(1),
          mfaVersion: version,
        }),
      )
      .nonempty(),
  })
  .refine(
    ({ assignments }) =>
      assignments.length === 1 || assignments.every(({ roleId }) => roleId !== null),
  );

type TransferPlan = z.infer<typeof transferPlanSchema>;
type TransferKeys = { sourceKey: Buffer; targetKey: string };

async function checkBatch(batch: TransferPlan, keys: TransferKeys) {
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

// 두 진입점은 DB 대상을 검증한 뒤 호출한다. 점검과 완료 건 재확인에는 자격 증명을 요청하지 않는다.
export async function executeTransfer(
  db: ReturnType<typeof getDatabase>,
  target: { name: string; role: string; serverStartedAt: string },
  batch: TransferPlan,
  keys: TransferKeys,
  credentials: () => Promise<{ email: string; password: string; otp: string }>,
  confirm?: string,
) {
  const { operatorId, operatorVersion, assignments } = batch;
  if (new Set(assignments.map((a) => a.accountId)).size !== assignments.length)
    throw new OperatorError("DUPLICATE_ACCOUNT");
  const { sourceKey, targetKey } = keys;
  if (sourceKey.length !== 32 || sourceKey.equals(parseAdminMfaKey(targetKey)))
    throw new OperatorError("INVALID_KEYS");
  const digest = createHmac("sha256", sourceKey)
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
  if (confirm !== undefined && digest !== confirm) throw new OperatorError("CONFIRMATION_MISMATCH");

  const [permissions] = await db.$client`select bool_and(
      has_table_privilege(current_user, relation, 'SELECT') and
      has_table_privilege(current_user, relation, 'INSERT') and
      not has_table_privilege(current_user, relation, 'UPDATE,DELETE,TRUNCATE')
    ) as valid from (values ('public.console_auth_transfer'), ('public.console_admin_registration'),
      ('public.console_admin_event')) as tables(relation)`;
  if (!permissions?.valid) throw new OperatorError("DATABASE_TARGET_REJECTED");
  const { pending, issues, skipped: existing } = await checkBatch(batch, keys);
  let skipped = existing;
  const summary = { total: assignments.length, skipped, ready: pending.length };
  if (issues.size) {
    return { success: false, ...summary, transferred: 0, issues: Object.fromEntries(issues) };
  }
  if (confirm === undefined) return { success: true, ...summary, confirm: digest };
  let transferred = 0;
  if (pending.length) {
    const { email, password, otp } = await credentials();
    const actor = await authenticateConsoleMfa(email, password, otp, sourceKey);
    if (actor?.id !== operatorId || actor.mfaVersion !== operatorVersion)
      throw new OperatorError("OPERATOR_REJECTED");
    for (const assignment of pending) {
      try {
        if ((await transferConsoleAdmin(assignment, keys)) === "transferred") transferred++;
        else skipped++;
      } catch (error) {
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
}
