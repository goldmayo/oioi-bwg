import { z } from "zod";
import { entityIdSchema } from "@oioi-bwg/contracts/entity-id";
import { requestSignupOtpSchema } from "@oioi-bwg/contracts/signup";
import { parseAdminMfaKey } from "@oioi-bwg/server/auth/admin-mfa-crypto";
import type { getDatabase } from "@oioi-bwg/server/db";
import {
  consoleBootstrapStatus,
  issueFirstSuper,
} from "@oioi-bwg/server/services/console-admin-enrollment";
import { issueAdminRecovery } from "@oioi-bwg/server/services/console-admin-recovery";
import { consoleAuthCutover } from "@oioi-bwg/server/services/console-auth-cutover-service";
import { OperatorError } from "./console-mfa-operator-policy";
import { verifyOperatorDatabaseTarget } from "./console-operator-runtime";
import { executeRecipient, recipientAction } from "./console-recipient";
import { executeTransfer, transferPlanSchema } from "./console-transfer-execution";

const credentials = z.strictObject({
  email: requestSignupOtpSchema.shape.email,
  password: z.string().min(1).max(1024),
  otp: z.string().regex(/^\d{6}$/),
});
const confirm = z.string().regex(/^[a-f0-9]{64}$/);
const mode = z.enum(["cutover", "abort"]);
const actionSchema = z.union([
  recipientAction,
  z.strictObject({ command: z.literal("bootstrap-status"), apply: z.literal(false) }),
  z.strictObject({ command: z.literal("auth-cutover"), mode, apply: z.literal(false) }),
  z.strictObject({
    command: z.literal("auth-cutover"),
    mode,
    apply: z.literal(true),
    allConsole: z.literal(true),
    confirm,
  }),
  z.strictObject({
    command: z.literal("admin-transfer"),
    plan: transferPlanSchema,
    apply: z.literal(false),
  }),
  z.strictObject({
    command: z.literal("admin-transfer"),
    plan: transferPlanSchema,
    apply: z.literal(true),
    confirm,
  }),
  z.strictObject({ command: z.literal("first-super"), apply: z.literal(true) }),
  z.strictObject({
    command: z.literal("admin-recovery"),
    apply: z.literal(true),
    identityVerified: z.literal(true),
    accountId: entityIdSchema,
    requestId: entityIdSchema,
    expectedVersion: z.int().positive().lt(2147483647),
  }),
]);
const accessSchema = z.strictObject({
  organizationId: entityIdSchema,
  operatorUid: z.int().min(1000).max(2147483647),
  action: actionSchema,
  private: z.unknown().optional(),
  targetKey: z.string().optional(),
  credentials: credentials.optional(),
  recipient: requestSignupOtpSchema.shape.email.optional(),
});

// 호스트가 공급한 실행자·조직과 개인 입력을 승인 요청 본문에서 분리한다.
export async function executeAccess(
  db: ReturnType<typeof getDatabase>,
  target: { name: string; role: string; serverStartedAt: string },
  input: unknown,
) {
  const result = accessSchema.safeParse(input);
  if (
    !result.success ||
    process.env.CONSOLE_AUTH_MODE !== "disabled" ||
    process.env.CONSOLE_MFA_ENROLLMENT_ENABLED !== "false"
  )
    throw new OperatorError("INVALID_REQUEST");
  const {
    organizationId,
    operatorUid,
    action,
    targetKey,
    credentials: actor,
    recipient,
  } = result.data;
  const first = action.command === "first-super";
  if (
    ("recipientUid" in action
      ? action.recipientUid === operatorUid || result.data.private === undefined
      : result.data.private !== undefined) ||
    first !== !!recipient ||
    (first || (action.command === "admin-transfer" && action.apply)) !== !!actor
  )
    throw new OperatorError("INVALID_REQUEST");
  await verifyOperatorDatabaseTarget(db, target);
  if (action.command === "bootstrap-status") {
    if (targetKey !== undefined) throw new OperatorError("INVALID_REQUEST");
    return { success: true, state: await consoleBootstrapStatus(organizationId) };
  }
  if (action.command === "auth-cutover") {
    if (targetKey !== undefined) throw new OperatorError("INVALID_REQUEST");
    return consoleAuthCutover(db, {
      organizationId,
      operatorUid,
      mode: action.mode,
      database: target,
      confirmation: action.apply ? action.confirm : undefined,
    });
  }
  const sourceKey = parseAdminMfaKey(process.env.CONSOLE_MFA_ENCRYPTION_KEY ?? "");
  if (
    !targetKey ||
    sourceKey.equals(parseAdminMfaKey(targetKey)) ||
    [process.env.CONSOLE_AUTH_SECRET, process.env.AUTH_SECRET].includes(targetKey)
  )
    throw new OperatorError("INVALID_KEYS");
  const [permissions] = await db.$client`select bool_and(
   has_table_privilege(current_user, relation, 'SELECT') and
   has_table_privilege(current_user, relation, 'INSERT') and
   not has_table_privilege(current_user, relation, 'UPDATE,DELETE,TRUNCATE')
 ) as valid from (values ('public.console_admin_registration'),('public.console_admin_event')) as tables(relation)`;
  if (!permissions?.valid) throw new OperatorError("DATABASE_TARGET_REJECTED");
  if (action.command === "admin-transfer") {
    if (action.plan.assignments.some((row) => row.organizationId !== organizationId))
      throw new OperatorError("INVALID_REQUEST");
    return executeTransfer(
      db,
      target,
      action.plan,
      { sourceKey, targetKey },
      async () => {
        if (!actor) throw new OperatorError("OPERATOR_REJECTED");
        return actor;
      },
      action.apply ? action.confirm : undefined,
    );
  }
  const baseURL = process.env.CONSOLE_ORIGIN;
  if (
    !baseURL ||
    !baseURL.startsWith("https://") ||
    new URL(baseURL).origin !== baseURL.replace(/\/$/, "")
  )
    throw new OperatorError("INVALID_REQUEST");
  const config = { organizationId, secret: targetKey, mfaKey: sourceKey, baseURL };
  if ("recipientUid" in action) return executeRecipient(config, action, result.data.private);
  let token: string | undefined;
  const deliver = async (value: string) => {
    token = value;
  };
  if (action.command === "admin-recovery") {
    const { accountId, requestId, expectedVersion } = action;
    await issueAdminRecovery(
      config,
      { accountId, requestId, expectedVersion, operatorUid },
      deliver,
    );
  } else {
    if (!actor || !recipient) throw new OperatorError("INVALID_REQUEST");
    await issueFirstSuper(config, actor, recipient, (_email, value) => deliver(value));
  }
  if (!token) throw new OperatorError("LINK_DELIVERY_FAILED");
  // 고정 launcher 전용 파이프에서만 소비하며 출력과 감사에는 넣지 않는다.
  return { success: true, token };
}
