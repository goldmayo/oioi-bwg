import { z } from "zod";
import { entityIdSchema } from "./entity-id";

export const ACTION = {
  READ: "read",
  CREATE: "create",
  UPDATE: "update",
  UPLOAD: "upload",
  PUBLISH: "publish",
  UNPUBLISH: "unpublish",
  DELETE: "delete",
  RESOLVE: "resolve",
  REJECT: "reject",
  APPROVE: "approve",
  REVIEW: "review",
  CARRY_OVER: "carryOver",
  PROCESS: "process",
  CONNECT: "connect",
  DISCONNECT: "disconnect",
  MANAGE: "manage",
  SUSPEND: "suspend",
  UNSUSPEND: "unsuspend",
  LOCK: "lock",
  UNLOCK: "unlock",
  REGISTER: "register",
  ANALYZE: "analyze",
  OVERRIDE: "override",
} as const;
export const APP_ACTIONS = Object.values(ACTION);

export const SUBJECT = {
  ALL: "all",
  ARTIST: "Artist",
  SONG: "Song",
  CHEER_GUIDE: "CheerGuide",
  HOME_CAROUSEL: "HomeCarousel",
  REVISION: "Revision",
  CONTRIBUTION: "Contribution",
  DISCUSSION_THREAD: "DiscussionThread",
  DISCUSSION_COMMENT: "DiscussionComment",
  REPORT: "Report",
  SANCTION: "Sanction",
  ACCOUNT: "Account",
  PROFILE: "Profile",
  OAUTH_IDENTITY: "OAuthIdentity",
  WAVEFORM_SOURCE: "WaveformSource",
  PERFORMANCE_SCHEDULE: "PerformanceSchedule",
  AUDIT_LOG: "AuditLog",
} as const;
export const APP_SUBJECTS = Object.values(SUBJECT);

export const SYSTEM_ROLE = { SUPER_ADMIN: "super_admin", OWNER: "owner" } as const;

// CLI 연결은 이후 조직 권한을 확장해도 이 범위만 발급한다.
export const OPERATOR_ACTIONS = [ACTION.READ, ACTION.REGISTER] as const;
const carouselRequired = [ACTION.READ] as const;

export const PERMISSION_MATRIX = {
  [SUBJECT.HOME_CAROUSEL]: {
    required: carouselRequired,
    delegatable: [...carouselRequired, ACTION.UPDATE, ACTION.UPLOAD],
    superOnly: [ACTION.PUBLISH, ACTION.UNPUBLISH],
  },
  [SUBJECT.WAVEFORM_SOURCE]: {
    required: OPERATOR_ACTIONS,
    delegatable: OPERATOR_ACTIONS,
    superOnly: [],
  },
} as const;

export const serializedAbilityRuleSchema = z.object({
  action: z.union([z.string(), z.array(z.string())]),
  subject: z.union([z.string(), z.array(z.string())]),
  inverted: z.boolean().optional(),
  conditions: z.record(z.string(), z.unknown()).optional(),
  fields: z.array(z.string()).optional(),
});

export const serializedAbilityResponseSchema = z.object({
  rules: z.array(serializedAbilityRuleSchema),
});

export const consoleAbilityResponseSchema = serializedAbilityResponseSchema.extend({
  accountId: entityIdSchema.nullable(),
});
export type ConsoleAbilityResponse = z.infer<typeof consoleAbilityResponseSchema>;

export type SerializedAbilityRule = z.infer<typeof serializedAbilityRuleSchema>;
export type SerializedAbilityResponse = z.infer<typeof serializedAbilityResponseSchema>;
