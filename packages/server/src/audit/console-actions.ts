// 기존 관리자 원장과 스냅샷·공개·Job·알림으로 확인되는 행동은 다시 기록하지 않는다.
export const auditAction = {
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
} as const;

export type AuditAction = (typeof auditAction)[keyof typeof auditAction];

export const operatorActions = [
  auditAction.operatorApproved,
  auditAction.operatorExchanged,
  auditAction.operatorReleased,
  auditAction.operatorRevoked,
  auditAction.waveformRegistered,
] as const;

// 조직이 없는 Auth.js 기반 Console도 같은 콘텐츠를 편집한다.
export const contentActions = [
  auditAction.songCreated,
  auditAction.songUpdated,
  auditAction.songDeleted,
  auditAction.albumCreated,
  auditAction.albumUpdated,
  auditAction.albumDeleted,
  auditAction.imageRequested,
  auditAction.imageStored,
  auditAction.draftSaved,
  auditAction.carouselPublished,
  auditAction.carouselHidden,
  auditAction.emptyGuideDeleted,
] as const;

// 조직 가입 전에도 실행할 수 있는 호스트의 계정 단위 조치다.
export const accountActions = [
  auditAction.accountSuspended,
  auditAction.accountRestored,
  auditAction.accountRoleChanged,
  auditAction.accountSessionsRevoked,
  auditAction.mfaReset,
] as const;
