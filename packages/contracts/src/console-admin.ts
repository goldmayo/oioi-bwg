import { z } from "zod";
import { PERMISSION_MATRIX, SUBJECT, SYSTEM_ROLE } from "./authorization";
import { entityIdSchema as id } from "./entity-id";
import { completeSignupSchema, requestSignupOtpSchema } from "./signup";
import { consoleMfaSetupSchema } from "./console-mfa";

const token = z
  .string()
  .max(128)
  .regex(/^[a-f0-9-]{36}\.[a-zA-Z0-9_-]{43}$/);
const otp = z.string().regex(/^\d{6}$/);
export const enrollmentSchema = z.strictObject({
  secret: z.string().regex(/^[A-Z2-7]{32}$/),
  signature: z.string().regex(/^[a-zA-Z0-9_-]{43}$/),
});
export const recoverySetupSchema = enrollmentSchema.extend({ expiresAt: z.iso.datetime() });
export const adminAccessSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("recover"),
    token,
    password: consoleMfaSetupSchema.shape.password,
  }),
  z.strictObject({ action: z.literal("replaceMfa"), token, ...enrollmentSchema.shape, otp }),
  z.strictObject({ action: z.literal("enroll"), token }),
  z.strictObject({
    action: z.literal("complete"),
    token,
    ...enrollmentSchema.shape,
    password: completeSignupSchema.shape.password,
    otp,
  }),
  z.strictObject({ action: z.literal("login"), ...consoleMfaSetupSchema.shape }),
  z.strictObject({ action: z.literal("verify"), otp }),
  z.strictObject({ action: z.literal("logout") }),
]);

export const storedRoleName = z
  .string()
  .regex(/^[a-z][a-z0-9_-]{0,62}$/)
  .refine(
    (name) =>
      ![SYSTEM_ROLE.OWNER, SYSTEM_ROLE.SUPER_ADMIN, "constructor", "prototype"].includes(name),
  );
export const delegatedRoleName = z.string().trim().toLowerCase().pipe(storedRoleName);
const role = delegatedRoleName;

function delegatedActions<T extends readonly [string, ...string[]]>({
  delegatable,
  required,
}: {
  delegatable: T;
  required: readonly T[number][];
}) {
  return z
    .array(z.enum(delegatable))
    .max(delegatable.length)
    .refine((values) => {
      const selected = new Set<string>(values);
      return selected.size === values.length && required.every((action) => selected.has(action));
    });
}

export const delegatedPermissions = z
  .strictObject({
    [SUBJECT.HOME_CAROUSEL]: delegatedActions(PERMISSION_MATRIX.HomeCarousel).optional(),
    [SUBJECT.WAVEFORM_SOURCE]: delegatedActions(PERMISSION_MATRIX.WaveformSource).optional(),
  } satisfies Record<keyof typeof PERMISSION_MATRIX, z.ZodType>)
  .refine((permission) => Object.values(permission).some(Boolean));

export const adminCommandSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("createRole"), role, permission: delegatedPermissions }),
  z.strictObject({ action: z.literal("updateRole"), role, permission: delegatedPermissions }),
  z.strictObject({ action: z.literal("deleteRole"), role }),
  z.strictObject({
    action: z.literal("invite"),
    role,
    email: requestSignupOtpSchema.shape.email.max(254).toLowerCase(),
  }),
  z.strictObject({ action: z.literal("resend"), invitationId: id }),
  z.strictObject({ action: z.literal("cancel"), invitationId: id }),
  z.strictObject({ action: z.literal("assign"), userId: id, role }),
  z.strictObject({ action: z.literal("revoke"), userId: id }),
]);
export const adminCommandResultSchema = z.strictObject({
  targetId: id,
  delivery: z.enum(["submitted", "failed"]).optional(),
});
// 요청을 시작한 경로에 대한 클라이언트의 힌트다. 열람이나 인가의 증거가 아니다.
export const consoleQuerySourceSchema = z.enum(["direct", "automatic", "retry"]);
export type ConsoleQuerySource = z.infer<typeof consoleQuerySourceSchema>;
const maskedEmail = z.union([
  z.literal("***"),
  z.string().regex(/^(?:[a-zA-Z0-9]{2})?\*{3}@[a-zA-Z0-9]\*{3}$/),
]);
export const adminOverviewSchema = z.strictObject({
  roles: z.array(z.strictObject({ id, role: storedRoleName, permission: delegatedPermissions })),
  members: z.array(z.strictObject({ userId: id, email: maskedEmail, role: z.string().nullable() })),
  invitations: z.array(
    z.strictObject({ id, email: maskedEmail, role: z.string(), expiresAt: z.iso.datetime() }),
  ),
});
export type AdminOverview = z.infer<typeof adminOverviewSchema>;
export type AdminCommand = z.input<typeof adminCommandSchema>;
export type AdminAccess = z.input<typeof adminAccessSchema>;
