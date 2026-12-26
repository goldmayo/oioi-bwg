import type { AuditEntry, AuditQuery } from "@oioi-bwg/contracts/console-audit";

export const scopeNames = {
  all: "전체",
  admin: "관리자",
  content: "콘텐츠",
  operator: "Operator",
  access: "접근",
} satisfies Record<AuditQuery["scope"], string>;

export const actionNames = {
  bootstrap: "관리자 최초 등록",
  invite: "관리자 초대",
  cancel: "초대 취소",
  accept: "초대 수락",
  createRole: "역할 생성",
  updateRole: "역할 수정",
  deleteRole: "역할 삭제",
  assign: "역할 배정",
  revoke: "역할 회수",
  issueRecovery: "복구 요청 발급",
  recover: "인증 수단 복구",
  "invitation.resent": "초대 재발송",
  "role.replaced": "역할 교체",
  "role.revoked": "역할 회수",
  "account.suspended": "계정 정지",
  "account.restored": "계정 정지 해제",
  "account.roleChanged": "계정 역할 변경",
  "account.sessionsRevoked": "계정 세션 회수",
  "recovery.deliveryFailed": "복구 안내 발송 실패",
  "mfa.reset": "인증기 초기화",
  "sessions.revoked": "세션 일괄 회수",
  "mail.requested": "메일 발송 요청",
  "mail.submission": "메일 제출",
  "song.created": "곡 생성",
  "song.updated": "곡 수정",
  "song.deleted": "곡 삭제",
  "album.created": "앨범 생성",
  "album.updated": "앨범 수정",
  "album.deleted": "앨범 삭제",
  "image.requested": "이미지 저장 요청",
  "image.storage": "이미지 저장",
  "carousel.draft": "홈 이미지 초안 저장",
  "carousel.published": "홈 이미지 공개",
  "carousel.hidden": "홈 이미지 숨김",
  "guide.emptyDeleted": "빈 응원법 삭제",
  "guide.transferred": "응원법 이관",
  "guide.snapshot": "응원법 버전 저장",
  "guide.publish": "응원법 공개",
  "guide.unpublish": "응원법 공개 해제",
  "operator.approved": "Operator 연결 승인",
  "operator.exchanged": "Operator 연결 발급",
  "operator.released": "Operator 연결 해제",
  "operator.revoked": "Operator 연결 회수",
  "waveform.registered": "파형 등록",
  "waveform.job": "파형 작업 종료",
  "notification.delivery": "파형 알림 전달",
  "admins.response": "관리자 목록 조회",
  "audit.response": "감사 이력 조회",
  "login.succeeded": "로그인 성공",
  "auth.limited": "반복 인증 제한",
  "access.denied": "접근 거절",
} satisfies Record<AuditEntry["action"], string>;

export const outcomeNames = {
  success: "성공",
  requested: "요청",
  submitted: "제출",
  failed: "실패",
  responded: "응답",
  denied: "거절",
  limited: "제한",
} satisfies Record<AuditEntry["outcome"], string>;

export const targetNames = {
  account: "계정",
  role: "역할",
  invitation: "초대",
  song: "곡",
  album: "앨범",
  asset: "이미지",
  carousel: "홈 이미지",
  guide: "응원법",
  batch: "이관 작업",
  connection: "연결",
  job: "파형 작업",
  request: "요청",
  admins: "관리자·초대",
  audit: "감사 이력",
  access: "접근",
  sessions: "전체 세션",
  content: "콘텐츠",
  operator: "Operator",
  waveform: "파형",
  recovery: "복구",
  enrollment: "인증기 등록",
  mfa: "다단계 인증",
  login: "로그인",
} satisfies Record<AuditEntry["target"]["kind"], string>;

export const originNames = {
  audit: "Console 감사 기록",
  admin: "관리자 원장",
  snapshot: "응원법 저장 버전",
  publication: "응원법 공개 이력",
  job: "파형 작업 결과",
  delivery: "알림 전달 이력",
};
export const actorNames = {
  host: "호스트 운영자",
  console: "관리자",
  operator: "Operator",
  account: "기록 계정",
  anonymous: "익명",
  worker: "자동 작업",
  unknown: "확인 불가",
};
export const reasonNames = {
  suspension: "계정 정지",
  roleReplaced: "역할 교체",
  accessChanged: "접근 권한 변경",
  roleRevoked: "역할 회수",
  mfaReset: "인증기 초기화",
  recovery: "복구",
  manual: "수동 회수",
  cutover: "인증 전환",
  abort: "인증 전환 중단",
};
export const sourceNames = { direct: "직접 요청", automatic: "자동 재조회", retry: "다시 시도" };
export const failureNames = {
  ENQUEUE_FAILED: "작업 접수 실패",
  PROCESSING_FAILED: "처리 실패",
  DLQ: "재처리 대기열 이동",
  DELIVERY_EXPIRED: "전달 기한 만료",
  SOURCE_CHANGED: "영상 변경",
};

export function evidenceNote(entry: AuditEntry) {
  switch (entry.action) {
    case "audit.response":
    case "admins.response":
      return "서버가 응답을 준비한 기록입니다. 조회 유형은 요청에서 제공한 정보이며 실제 열람 여부는 확인할 수 없습니다.";
    case "notification.delivery":
    case "mail.submission":
    case "mail.requested":
      return "요청이나 발송 서비스의 접수 기록으로 실제 수신 여부를 확인할 수 없습니다.";
    case "accept":
      return "이전 기록의 수행자는 초대자일 수 있어 수락자로 표시하지 않습니다.";
    case "guide.snapshot":
    case "guide.publish":
    case "guide.unpublish":
      return "저장과 공개는 별도 기록입니다. 이관 당시 지정된 계정은 원작자와 다를 수 있습니다.";
    case "waveform.job":
      return "작업 결과만으로 수행자를 알 수 없습니다. 등록자는 파형 등록 기록에서 확인합니다. 곡을 삭제하면 작업 기록도 사라집니다.";
    case "waveform.registered":
      return "공동 요청자를 등록자로 표시하지 않습니다. 곡을 삭제하면 작업 결과가 남지 않을 수 있습니다.";
    case "image.requested":
    case "image.storage":
      return "이미지 저장과 실제 콘텐츠 반영은 별도 작업입니다.";
    case "auth.limited":
      return "제한 종류만 기록하며 시도한 사람의 신원을 추정하지 않습니다.";
    default:
      return "발생 당시 남은 기록입니다. 이후 대상이 변경되거나 삭제됐을 수 있습니다.";
  }
}
