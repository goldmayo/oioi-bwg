import { entityIdSchema as id } from "@oioi-bwg/contracts/entity-id";
import { z } from "zod";

import { ACCOUNT_ROLES } from "../db/schema";
import { type accountActions, auditAction as action, type AuditAction } from "./console-actions";

const count = z.int32().nonnegative();
const consoleActor = z.strictObject({ channel: z.literal("console"), accountId: id });
const operator = z.strictObject({ channel: z.literal("operator"), accountId: id });
const host = z.strictObject({ channel: z.literal("host"), uid: count });
const worker = z.strictObject({ channel: z.literal("worker") });
const success = z.literal("success");
const requested = z.literal("requested");
const responded = z.literal("responded");

// id는 서버가 논리 이벤트마다 한 번 정한다. 재시도에도 같은 id를 사용한다.
function event<
  A extends AuditAction,
  Actor extends z.ZodType,
  Details extends z.ZodType,
  Outcome extends z.ZodType,
>(name: A, actor: Actor, details: Details, outcome: Outcome) {
  return z.strictObject({
    id,
    organizationId: id,
    action: z.literal(name),
    actor,
    details,
    outcome,
  });
}

const adminLink = z.strictObject({ adminEventId: id });
const account = z.strictObject({ accountId: id });
function accountEvent<A extends (typeof accountActions)[number], D extends z.ZodType>(
  name: A,
  details: D,
) {
  return event(name, host, details, success).extend({ organizationId: z.null() });
}
const requestLink = z.strictObject({ requestId: id });
const querySource = z.enum(["direct", "automatic", "retry"]);
const reason = z.enum([
  "suspension",
  "roleRevoked",
  "mfaReset",
  "recovery",
  "manual",
  "cutover",
  "abort",
]);
const connection = z.strictObject({ connectionId: id });
const version = z.int32().positive();
const carousel = z.strictObject({ carouselId: id, version });
const assetBytes = z
  .int32()
  .positive()
  .max(5 * 1024 * 1024);
const asset = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("album"),
    assetId: z.uuidv4(),
    format: z.enum(["avif", "jpeg", "png", "webp"]),
    bytes: assetBytes,
  }),
  z.strictObject({
    kind: z.literal("home"),
    assetId: id,
    format: z.literal("webp"),
    bytes: assetBytes,
  }),
]);

function distinct<T extends z.ZodType>(item: T) {
  return z
    .array(item)
    .min(1)
    .refine((values) => new Set(values).size === values.length);
}

// 쓰기 DTO에 필드가 추가되어도 감사 허용 범위는 자동으로 늘어나지 않는다.
const album = z.strictObject({
  albumId: id,
  fields: distinct(z.enum(["name", "slug", "imgUrl", "color", "releaseDate", "isVisible"])),
});
const song = z.strictObject({
  songId: id,
  albumId: id,
  fields: distinct(
    z.enum([
      "title",
      "albumId",
      "slug",
      "youtubeId",
      "hasOfficialCheer",
      "isTitle",
      "order",
      "isVisible",
    ]),
  ),
});
const visibility = z
  .strictObject({ before: z.boolean(), after: z.boolean() })
  .refine((v) => v.before !== v.after);
function matchesVisibility(input: { fields: string[]; visibility?: unknown }) {
  return input.fields.includes("isVisible") === (input.visibility !== undefined);
}
const slideChange = z.union([
  z.strictObject({ slideId: id, kind: z.enum(["added", "removed", "edited", "moved"]) }),
  z
    .strictObject({ slideId: id, kind: z.literal("image"), before: id, after: id })
    .refine((v) => v.before !== v.after),
]);

export const consoleEventSchema = z.discriminatedUnion("action", [
  // 기존 관리자 원장 ID로 대상·역할을 찾아 보완한다. 과거 accept의 수행자를 덮어쓰지 않는다.
  event(action.invitationResent, consoleActor, adminLink, success),
  event(
    action.roleReplaced,
    consoleActor,
    adminLink
      .extend({ previousRoleId: id, nextRoleId: id })
      .refine((v) => v.previousRoleId !== v.nextRoleId),
    success,
  ),
  event(action.roleRevoked, consoleActor, adminLink.extend({ previousRoleId: id }), success),
  accountEvent(action.accountSuspended, account),
  accountEvent(action.accountRestored, account),
  accountEvent(action.mfaReset, account),
  accountEvent(action.accountSessionsRevoked, account),
  accountEvent(
    action.accountRoleChanged,
    account
      .extend({
        previousRole: z.enum(ACCOUNT_ROLES),
        nextRole: z.enum(ACCOUNT_ROLES),
      })
      .refine((v) => v.previousRole !== v.nextRole),
  ),
  event(
    action.recoveryDeliveryFailed,
    host,
    adminLink.extend({ proofDiscarded: z.boolean() }),
    z.literal("failed"),
  ),
  event(
    action.sessionsRevoked,
    host,
    z
      .strictObject({
        scope: z.literal("all-console"),
        mode: z.enum(["cutover", "abort"]),
        sessions: count,
        loginProofs: count,
        operators: count,
        push: count,
      })
      .refine((v) => v.sessions + v.loginProofs + v.operators + v.push > 0),
    success,
  ),
  // 외부 응답이 불명확할 때는 요청만 유지하고, 대조가 끝나면 결과 한 건을 추가한다.
  event(action.mailRequested, consoleActor, adminLink, requested),
  event(
    action.mailSubmission,
    z.union([consoleActor, worker]),
    requestLink,
    z.enum(["submitted", "failed"]),
  ),
  event(action.songCreated, consoleActor, song.extend({ isVisible: z.boolean() }), success),
  event(
    action.songUpdated,
    consoleActor,
    song.extend({ visibility: visibility.optional() }).refine(matchesVisibility),
    success,
  ),
  event(
    action.songDeleted,
    consoleActor,
    z.strictObject({ songId: id, albumId: id, guideCount: count }),
    success,
  ),
  event(action.albumCreated, consoleActor, album.extend({ isVisible: z.boolean() }), success),
  event(
    action.albumUpdated,
    consoleActor,
    album.extend({ visibility: visibility.optional() }).refine(matchesVisibility),
    success,
  ),
  event(
    action.albumDeleted,
    consoleActor,
    z.strictObject({ albumId: id, songCount: count, guideCount: count }),
    success,
  ),
  event(action.imageRequested, consoleActor, asset, requested),
  event(action.imageStored, consoleActor, requestLink, z.enum(["success", "failed"])),
  event(
    action.draftSaved,
    consoleActor,
    carousel.extend({
      changes: z
        .array(slideChange)
        .min(1)
        .max(50)
        .refine(
          (changes) => new Set(changes.map((c) => c.slideId + c.kind)).size === changes.length,
        ),
    }),
    success,
  ),
  event(
    action.carouselPublished,
    consoleActor,
    carousel.extend({ publishedCount: count.min(1).max(10) }),
    success,
  ),
  event(
    action.carouselHidden,
    consoleActor,
    carousel.extend({ publishedCount: z.literal(0) }),
    success,
  ),
  event(
    action.emptyGuideDeleted,
    consoleActor,
    z.strictObject({ guideId: id, songId: id }),
    success,
  ),
  event(
    action.guidesTransferred,
    host,
    z.strictObject({ jobId: id, count: count.positive() }),
    success,
  ),
  event(action.operatorApproved, consoleActor, connection, success),
  event(action.operatorExchanged, operator, connection, success),
  event(action.operatorReleased, operator, connection, success),
  event(
    action.operatorRevoked,
    z.union([consoleActor, host, worker]),
    connection.extend({ approvedBy: id, reason }),
    success,
  ),
  event(
    action.waveformRegistered,
    z.union([consoleActor, operator, worker]),
    z.strictObject({ jobId: id, replaced: z.boolean() }),
    success,
  ),
  event(
    action.adminListResponse,
    consoleActor,
    z.strictObject({
      source: querySource,
      memberCount: count,
      invitationCount: count,
      masked: z.literal(true),
    }),
    responded,
  ),
  event(
    action.auditResponse,
    consoleActor,
    z.strictObject({
      source: querySource,
      scope: z.enum(["all", "admin", "content", "operator", "access"]),
      count,
    }),
    responded,
  ),
  event(
    action.loginSucceeded,
    consoleActor,
    z.strictObject({ method: z.enum(["betterAuth", "authJs"]) }),
    success,
  ),
  event(
    action.authLimited,
    z.strictObject({ channel: z.literal("anonymous") }),
    z.strictObject({ kind: z.enum(["login", "mfa", "enrollment", "recovery"]) }),
    z.literal("limited"),
  ),
  event(
    action.accessDenied,
    z.union([consoleActor, operator]),
    z.strictObject({
      operation: z.enum(["admin", "audit", "recovery", "operator", "waveform", "content"]),
      code: z.literal("FORBIDDEN"),
    }),
    z.literal("denied"),
  ),
]);

export type ConsoleEvent = z.infer<typeof consoleEventSchema>;
