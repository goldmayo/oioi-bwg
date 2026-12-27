import { z } from "zod";
import { consoleQuerySourceSchema } from "./console-admin";
import { entityIdSchema } from "./entity-id";

export const auditScopeSchema = z.enum(["all", "admin", "content", "operator", "access"]);
export const auditActionSchema = z.enum({
  invitationResent: "invitation.resent",
  roleReplaced: "role.replaced",
  roleRevoked: "role.revoked",
  accountSuspended: "account.suspended",
  accountRestored: "account.restored",
  accountRoleChanged: "account.roleChanged",
  accountSessionsRevoked: "account.sessionsRevoked",
  recoveryDeliveryFailed: "recovery.deliveryFailed",
  mfaReset: "mfa.reset",
  sessionsRevoked: "sessions.revoked",
  mailRequested: "mail.requested",
  mailSubmission: "mail.submission",
  songCreated: "song.created",
  songUpdated: "song.updated",
  songDeleted: "song.deleted",
  albumCreated: "album.created",
  albumUpdated: "album.updated",
  albumDeleted: "album.deleted",
  imageRequested: "image.requested",
  imageStored: "image.storage",
  draftSaved: "carousel.draft",
  carouselPublished: "carousel.published",
  carouselHidden: "carousel.hidden",
  emptyGuideDeleted: "guide.emptyDeleted",
  guidesTransferred: "guide.transferred",
  operatorApproved: "operator.approved",
  operatorExchanged: "operator.exchanged",
  operatorReleased: "operator.released",
  operatorRevoked: "operator.revoked",
  waveformRegistered: "waveform.registered",
  adminListResponse: "admins.response",
  auditResponse: "audit.response",
  loginSucceeded: "login.succeeded",
  authLimited: "auth.limited",
  accessDenied: "access.denied",
} as const);
export const revocationReasonSchema = z.enum([
  "suspension",
  "roleReplaced",
  "accessChanged",
  "roleRevoked",
  "mfaReset",
  "recovery",
  "manual",
  "cutover",
  "abort",
]);

const businessAction = z.enum([
  "bootstrap",
  "invite",
  "cancel",
  "accept",
  "createRole",
  "updateRole",
  "deleteRole",
  "assign",
  "revoke",
  "issueRecovery",
  "recover",
  "guide.snapshot",
  "guide.publish",
  "guide.unpublish",
  "waveform.job",
  "notification.delivery",
]);

// 여러 원장의 시각과 UUID가 모두 같을 때까지 구분한다. JS Date로 자르면 마이크로초가 유실된다.
const position = z.strictObject({
  at: z.iso.datetime({ precision: 6 }),
  id: entityIdSchema,
  origin: z.enum(["audit", "admin", "snapshot", "publication", "job", "delivery"]),
});
const cursor = z
  .string()
  .max(90)
  .transform((value) => {
    const [at, id, origin, ...extra] = value.split("~");
    return extra.length ? null : { at, id, origin };
  })
  .pipe(position);
export const auditQuerySchema = z.strictObject({
  scope: auditScopeSchema.default("all"),
  reads: z.literal("include").optional(),
  cursor: cursor.optional(),
});
export type AuditQuery = z.infer<typeof auditQuerySchema>;

const count = z.int32().nonnegative();
const actor = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("host"), uid: count }),
  z.strictObject({ kind: z.enum(["console", "operator", "account"]), accountId: entityIdSchema }),
  z.strictObject({ kind: z.enum(["worker", "anonymous", "unknown"]) }),
]);

export const auditEntrySchema = position.extend({
  action: z.union([auditActionSchema, businessAction]),
  outcome: z.enum([
    "success",
    "failed",
    "requested",
    "submitted",
    "responded",
    "limited",
    "denied",
  ]),
  actor,
  target: z.strictObject({
    kind: z.enum([
      "account",
      "role",
      "invitation",
      "song",
      "album",
      "asset",
      "carousel",
      "guide",
      "batch",
      "connection",
      "job",
      "request",
      "admins",
      "audit",
      "access",
      "sessions",
      "content",
      "operator",
      "waveform",
      "recovery",
      "enrollment",
      "mfa",
      "login",
    ]),
    id: z.uuid().optional(),
  }),
  evidence: z.strictObject({
    referenceId: entityIdSchema.optional(),
    version: count.optional(),
    source: consoleQuerySourceSchema.optional(),
    scope: auditScopeSchema.optional(),
    includedReads: z.boolean().optional(),
    count: count.optional(),
    invitationCount: count.optional(),
    method: z.enum(["authJs", "betterAuth"]).optional(),
    reason: revocationReasonSchema.optional(),
    replaced: z.boolean().optional(),
    errorCode: z
      .enum(["ENQUEUE_FAILED", "PROCESSING_FAILED", "DLQ", "DELIVERY_EXPIRED", "SOURCE_CHANGED"])
      .optional(),
  }),
});
export type AuditEntry = z.infer<typeof auditEntrySchema>;
export const auditPageSchema = z.strictObject({
  items: z.array(auditEntrySchema).max(25),
  nextCursor: z
    .string()
    .refine((value) => cursor.safeParse(value).success)
    .nullable(),
});
export type AuditPage = z.infer<typeof auditPageSchema>;
