import { consoleQuerySourceSchema as querySource } from "@oioi-bwg/contracts/console-admin";
import { entityIdSchema as id } from "@oioi-bwg/contracts/entity-id";
import { z } from "zod";

import { ACCOUNT_ROLES } from "../db/schema";
import {
  type accountActions,
  type contentActions,
  type operatorActions,
  auditAction as action,
  type AuditAction,
} from "./console-actions";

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
function contentEvent<
  A extends (typeof contentActions)[number],
  D extends z.ZodType,
  O extends z.ZodType,
>(name: A, details: D, outcome: O) {
  return event(name, consoleActor, details, outcome).extend({ organizationId: id.nullable() });
}
const account = z.strictObject({ accountId: id });
function accountEvent<A extends (typeof accountActions)[number], D extends z.ZodType>(
  name: A,
  details: D,
) {
  return event(name, host, details, success).extend({ organizationId: z.null() });
}
const requestLink = z.strictObject({ requestId: id });
const reason = z.enum([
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
const connection = z.strictObject({ connectionId: id });
// 전환 전 연결과 자동 실행에는 Better Auth 조직이 없다.
function operatorEvent<
  A extends (typeof operatorActions)[number],
  Actor extends z.ZodType,
  D extends z.ZodType,
>(name: A, actor: Actor, details: D) {
  return event(name, actor, details, success).extend({ organizationId: id.nullable() });
}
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
export const albumAuditFields = [
  "name",
  "slug",
  "imgUrl",
  "color",
  "releaseDate",
  "isVisible",
] as const;
export const songAuditFields = [
  "title",
  "albumId",
  "slug",
  "youtubeId",
  "hasOfficialCheer",
  "isTitle",
  "order",
  "isVisible",
  "lyrics",
] as const;
const waveformsDeleted = {
  waveformCount: count,
  waveformJobCount: count,
  waveformRequesterCount: count,
};
const album = z.strictObject({
  albumId: id,
  fields: distinct(z.enum(albumAuditFields)),
});
const song = z.strictObject({
  songId: id,
  albumId: id,
  fields: distinct(z.enum(songAuditFields)),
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
  contentEvent(action.songCreated, song.extend({ isVisible: z.boolean() }), success),
  contentEvent(
    action.songUpdated,
    song.extend({ visibility: visibility.optional() }).refine(matchesVisibility),
    success,
  ),
  contentEvent(
    action.songDeleted,
    z.strictObject({ songId: id, albumId: id, ...waveformsDeleted }),
    success,
  ),
  contentEvent(action.albumCreated, album.extend({ isVisible: z.boolean() }), success),
  contentEvent(
    action.albumUpdated,
    album.extend({ visibility: visibility.optional() }).refine(matchesVisibility),
    success,
  ),
  contentEvent(
    action.albumDeleted,
    z.strictObject({ albumId: id, songCount: count, ...waveformsDeleted }),
    success,
  ),
  contentEvent(action.imageRequested, asset, requested),
  contentEvent(action.imageStored, requestLink, z.enum(["success", "failed"])),
  contentEvent(
    action.draftSaved,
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
  contentEvent(
    action.carouselPublished,
    carousel.extend({ publishedCount: count.max(10) }),
    success,
  ),
  contentEvent(action.carouselHidden, carousel.extend({ publishedCount: z.literal(0) }), success),
  contentEvent(action.emptyGuideDeleted, z.strictObject({ guideId: id, songId: id }), success),
  event(
    action.guidesTransferred,
    host,
    z.strictObject({ batchId: id, jobId: id, count: z.literal(1) }),
    success,
  ).extend({ organizationId: z.null() }),
  operatorEvent(action.operatorApproved, consoleActor, connection),
  operatorEvent(action.operatorExchanged, operator, connection),
  operatorEvent(action.operatorReleased, operator, connection),
  operatorEvent(
    action.operatorRevoked,
    z.union([consoleActor, host, worker]),
    connection.extend({ approvedBy: id, reason }),
  ),
  operatorEvent(
    action.waveformRegistered,
    z.union([consoleActor, operator, worker]),
    z.strictObject({ jobId: id, replaced: z.boolean() }),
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
  )
    .extend({ organizationId: id.nullable() })
    .refine(
      ({ details, organizationId }) => (details.method === "authJs") === (organizationId === null),
    ),
  event(
    action.authLimited,
    z.strictObject({ channel: z.literal("anonymous") }),
    z.strictObject({ kind: z.enum(["login", "mfa", "enrollment", "recovery"]) }),
    z.literal("limited"),
  ).extend({ organizationId: id.nullable() }),
  event(
    action.accessDenied,
    z.union([consoleActor, operator]),
    z.strictObject({
      operation: z.enum(["admin", "audit", "recovery", "operator", "waveform", "content"]),
      code: z.literal("FORBIDDEN"),
    }),
    z.literal("denied"),
  ).extend({ organizationId: id.nullable() }),
]);

export type ConsoleEvent = z.infer<typeof consoleEventSchema>;
