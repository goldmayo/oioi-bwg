import { describe, expect, it, vi } from "vitest";

import { createEntityId } from "../db/entity-id";
import { recordConsoleAudit } from "../services/console-audit";
import {
  accountActions,
  contentActions,
  operatorActions,
  auditAction as action,
} from "./console-actions";
import { consoleEventSchema } from "./console-event";

const id = createEntityId();
const organizationId = createEntityId();
const target = createEntityId();
const other = createEntityId();
const admin = { channel: "console", accountId: id };

it("조직이 없는 로그인은 Auth.js에서만 기록한다", () => {
  const event = {
    id,
    organizationId: null,
    actor: admin,
    action: action.loginSucceeded,
    details: { method: "authJs" },
    outcome: "success",
  };
  expect(consoleEventSchema.parse(event)).toEqual(event);
  expect(consoleEventSchema.safeParse({ ...event, organizationId }).success).toBe(false);
});
const host = { channel: "host", uid: 0 };
const operator = { channel: "operator", accountId: id };
const worker = { channel: "worker" };
const link = { adminEventId: target };
const account = { accountId: target };
const song = { songId: target, albumId: other };
const waveformsDeleted = { waveformCount: 1, waveformJobCount: 2, waveformRequesterCount: 3 };
const carousel = { carouselId: target, version: 1 };
const connection = { connectionId: target };
const visibility = { before: true, after: false };
const asset = { kind: "home", assetId: target, format: "webp", bytes: 1024 };
const masked = { source: "automatic", memberCount: 1, invitationCount: 2, masked: true };
const cases = {
  [action.invitationResent]: [admin, link],
  [action.roleReplaced]: [admin, { ...link, previousRoleId: target, nextRoleId: other }],
  [action.roleRevoked]: [admin, { ...link, previousRoleId: target }],
  [action.accountSuspended]: [host, account],
  [action.accountRestored]: [host, account],
  [action.accountRoleChanged]: [host, { ...account, previousRole: "ADMIN", nextRole: "USER" }],
  [action.accountSessionsRevoked]: [host, account],
  [action.recoveryDeliveryFailed]: [host, { ...link, proofDiscarded: true }, "failed"],
  [action.mfaReset]: [host, account],
  [action.sessionsRevoked]: [
    host,
    {
      scope: "all-console",
      mode: "cutover",
      sessions: 1,
      loginProofs: 0,
      operators: 2,
      push: 1,
    },
  ],
  [action.mailRequested]: [admin, link, "requested"],
  [action.mailSubmission]: [worker, { requestId: target }, "submitted"],
  [action.songCreated]: [admin, { ...song, fields: ["title"], isVisible: true }],
  [action.songUpdated]: [admin, { ...song, fields: ["isVisible"], visibility }],
  [action.songDeleted]: [admin, { ...song, ...waveformsDeleted }],
  [action.albumCreated]: [admin, { albumId: target, fields: ["name"], isVisible: false }],
  [action.albumUpdated]: [admin, { albumId: target, fields: ["color"] }],
  [action.albumDeleted]: [admin, { albumId: target, songCount: 1, ...waveformsDeleted }],
  [action.imageRequested]: [admin, asset, "requested"],
  [action.imageStored]: [admin, { requestId: other }, "success"],
  [action.draftSaved]: [
    admin,
    { ...carousel, changes: [{ kind: "image", slideId: target, before: other, after: id }] },
  ],
  [action.carouselPublished]: [admin, { ...carousel, publishedCount: 2 }],
  [action.carouselHidden]: [admin, { ...carousel, publishedCount: 0 }],
  [action.emptyGuideDeleted]: [admin, { songId: target, guideId: other }],
  [action.guidesTransferred]: [host, { batchId: other, jobId: target, count: 1 }],
  [action.operatorApproved]: [admin, connection],
  [action.operatorExchanged]: [operator, connection],
  [action.operatorReleased]: [operator, connection],
  [action.operatorRevoked]: [worker, { ...connection, approvedBy: id, reason: "recovery" }],
  [action.waveformRegistered]: [operator, { jobId: target, replaced: true }],
  [action.adminListResponse]: [admin, masked, "responded"],
  [action.auditResponse]: [admin, { source: "direct", scope: "content", count: 0 }, "responded"],
  [action.loginSucceeded]: [admin, { method: "betterAuth" }],
  [action.authLimited]: [{ channel: "anonymous" }, { kind: "mfa" }, "limited"],
  [action.accessDenied]: [admin, { operation: "admin", code: "FORBIDDEN" }, "denied"],
} satisfies Record<(typeof action)[keyof typeof action], [object, object, string?]>;

describe("감사 저장 허용 목록", () => {
  it.each(Object.entries(cases))(
    "%s의 최소 정보만 허용한다",
    (name, [actor, details, outcome = "success"]) => {
      const scope =
        accountActions.some((a) => a === name) || name === action.guidesTransferred
          ? null
          : organizationId;
      const event = { id, organizationId: scope, actor, action: name, outcome, details };
      expect(consoleEventSchema.parse(event)).toEqual(event);
      expect(
        consoleEventSchema.safeParse({
          ...event,
          organizationId: scope === null ? organizationId : null,
        }).success,
      ).toBe(
        [...contentActions, ...operatorActions, action.authLimited, action.accessDenied].some(
          (a) => a === name,
        ),
      );
      const secret = "private@example.invalid";
      for (const extra of [
        { createdAt: new Date() },
        { url: secret },
        { actor: { ...actor, ip: secret } },
        { details: { ...details, email: secret } },
        { details: { ...details, raw: secret } },
        { organizationId: secret },
        { organizationId: undefined },
        { id: secret },
        { outcome: "received" },
        { outcome: "unknown" },
      ])
        expect(consoleEventSchema.safeParse({ ...event, ...extra }).success).toBe(false);
    },
  );

  it.each([
    [action.songUpdated, { ...song, fields: ["isVisible"] }],
    [action.songUpdated, { ...song, fields: ["title"], visibility }],
    [
      action.songUpdated,
      { ...song, fields: ["isVisible"], visibility: { before: true, after: true } },
    ],
    [action.songUpdated, { ...song, fields: ["lrcText"] }],
    [action.albumUpdated, { albumId: target, fields: ["name", "name"] }],
    [action.albumUpdated, { albumId: target, fields: [] }],
    [
      action.draftSaved,
      { ...carousel, changes: [{ kind: "edited", slideId: id, alt: "sensitive" }] },
    ],
    [action.draftSaved, { ...carousel, changes: [] }],
    [action.roleReplaced, { ...link, previousRoleId: id, nextRoleId: id }],
    [action.invitationResent, { adminEventId: "external@example.invalid" }],
  ])("%s의 잘못된 값과 무변경을 거절한다", (name, details) => {
    expect(
      consoleEventSchema.safeParse({
        id,
        organizationId,
        actor: admin,
        action: name,
        details,
        outcome: "success",
      }).success,
    ).toBe(false);
  });

  it("마스킹 미적용, 일반 로그인 실패와 수행자·경로 혼동을 거절한다", () => {
    const list = {
      id,
      organizationId,
      actor: admin,
      action: action.adminListResponse,
      outcome: "responded",
      details: masked,
    };
    for (const extra of [
      { actor: operator },
      { actor: host },
      { actor: worker },
      { actor: { channel: "anonymous" } },
      { details: { ...masked, masked: false } },
      { details: { ...masked, memberCount: -1 } },
      { details: { ...masked, source: "human" } },
      { action: "login.failed" },
    ])
      expect(consoleEventSchema.safeParse({ ...list, ...extra }).success).toBe(false);
  });

  it("허용되지 않은 원문은 저장소 호출과 오류 내용에서 제외한다", async () => {
    const tx = { insert: vi.fn() };
    const event = {
      id,
      organizationId,
      actor: admin,
      action: action.imageRequested,
      outcome: "requested",
      details: { ...asset, fileName: "private.png" },
    };
    await expect(recordConsoleAudit(tx as never, event as never)).rejects.toThrow(
      /^CONSOLE_AUDIT_EVENT_INVALID$/,
    );
    expect(tx.insert).not.toHaveBeenCalled();
  });
});
