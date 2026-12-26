import { z } from "zod";
import {
  adminAccessSchema,
  delegatedPermissions,
  delegatedRoleName,
} from "@oioi-bwg/contracts/console-admin";
import { entityIdSchema } from "@oioi-bwg/contracts/entity-id";
import {
  type AdminConfig,
  beginAdminEnrollment,
  completeAdminEnrollment,
} from "@oioi-bwg/server/services/console-admin-enrollment";
import { manageConsoleAdmins } from "@oioi-bwg/server/services/console-admin-management";
import {
  beginAdminRecovery,
  completeAdminRecovery,
} from "@oioi-bwg/server/services/console-admin-recovery";
import {
  beginConsoleLogin,
  completeConsoleLogin,
  consoleCookieNames,
  logoutConsoleAdmin,
} from "@oioi-bwg/server/services/console-login-service";
import { OperatorError } from "./console-mfa-operator-policy";

const recipient = { apply: z.literal(true), recipientUid: z.int().min(1000).max(2147483647) };
export const recipientAction = z.union([
  z.strictObject({
    ...recipient,
    command: z.enum(["accept-first", "accept-recovery"]),
    grantId: entityIdSchema,
  }),
  z.strictObject({
    ...recipient,
    command: z.literal("prepare-role"),
    role: delegatedRoleName,
    permission: delegatedPermissions,
  }),
]);

function reject(): never {
  throw new OperatorError("INVALID_REQUEST");
}

// 승인한 작업과 개인 터미널 입력은 분리한다. 로그인 세션은 역할 생성 한 번에만 쓴다.
export async function executeRecipient(
  config: AdminConfig,
  action: z.infer<typeof recipientAction>,
  input: unknown,
) {
  const parsed = z.looseObject({ step: z.enum(["begin", "complete", "role"]) }).safeParse(input);
  if (!parsed.success) reject();
  const { step, ...fields } = parsed.data;
  if ("action" in fields) reject();
  if (action.command === "prepare-role") {
    if (step !== "role") reject();
    const { otp, ...credentials } = fields;
    const login = adminAccessSchema.safeParse({ action: "login", ...credentials });
    const verify = adminAccessSchema.safeParse({ action: "verify", otp });
    if (
      !login.success ||
      login.data.action !== "login" ||
      !verify.success ||
      verify.data.action !== "verify"
    )
      reject();
    const line = await beginConsoleLogin(config, login.data.email, login.data.password);
    const prefix = consoleCookieNames(config.baseURL).challenge + "=";
    if (!line.startsWith(prefix)) reject();
    const challenge = line.slice(prefix.length).split(";")[0]!;
    let cookie: string | null = null;
    try {
      const session = await completeConsoleLogin(config, challenge, verify.data.otp);
      cookie = session.split(";")[0]!;
      const result = await manageConsoleAdmins(
        config,
        cookie,
        { action: "createRole", role: action.role, permission: action.permission },
        { channel: "local", deliver: async () => reject() },
      );
      if (!("targetId" in result)) reject();
      return { success: true, roleId: result.targetId };
    } finally {
      await logoutConsoleAdmin(config, cookie, undefined, cookie ? undefined : challenge);
    }
  }
  if (step === "role") reject();
  const first = action.command === "accept-first";
  const operation =
    step === "begin" ? (first ? "enroll" : "recover") : first ? "complete" : "replaceMfa";
  const request = adminAccessSchema.safeParse({ action: operation, ...fields });
  if (
    !request.success ||
    !("token" in request.data) ||
    !request.data.token.startsWith(action.grantId + ".")
  )
    reject();
  const data = request.data;
  switch (data.action) {
    case "enroll":
      return { success: true, ...(await beginAdminEnrollment(config, data.token, "bootstrap")) };
    case "recover":
      return { success: true, ...(await beginAdminRecovery(config, data.token, data.password)) };
    case "complete":
      await completeAdminEnrollment(config, data.token, data, "bootstrap");
      break;
    case "replaceMfa":
      await completeAdminRecovery(config, data.token, data);
  }
  return { success: true };
}
