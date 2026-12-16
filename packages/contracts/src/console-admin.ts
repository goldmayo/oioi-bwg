import { z } from "zod";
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

export const delegatedRoleName = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z][a-z0-9_-]{0,62}$/)
  .refine((name) => !["owner", "super_admin", "constructor", "prototype"].includes(name));
export const delegatedCarouselActions = ["read", "update", "upload"] as const;
export const delegatedWaveformActions = ["read", "register"] as const;
const role = delegatedRoleName;
const actions = z
  .array(z.enum(delegatedCarouselActions))
  .max(3)
  .refine((values) => values.includes("read") && new Set(values).size === values.length);
export const delegatedPermissions = z
  .strictObject({
    HomeCarousel: actions.optional(),
    WaveformSource: z
      .array(z.enum(delegatedWaveformActions))
      .length(2)
      .refine((values) => new Set(values).size === 2)
      .optional(),
  })
  .refine((p) => !!p.HomeCarousel || !!p.WaveformSource);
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
const email = z.string().includes("***");
export const adminOverviewSchema = z.strictObject({
  roles: z.array(
    z
      .strictObject({
        id,
        role: z.string(),
        actions: z.array(z.enum(delegatedCarouselActions)),
        operator: z.boolean().optional(),
      })
      .refine((r) => (r.actions.length ? actions.safeParse(r.actions).success : !!r.operator)),
  ),
  members: z.array(z.strictObject({ userId: id, email, role: z.string().nullable() })),
  invitations: z.array(
    z.strictObject({ id, email, role: z.string(), expiresAt: z.iso.datetime() }),
  ),
});
export type AdminOverview = z.infer<typeof adminOverviewSchema>;
export type AdminCommand = z.input<typeof adminCommandSchema>;
export type AdminAccess = z.input<typeof adminAccessSchema>;
