/** 제출 전 중단 또는 제공자가 확인한 거절만 나타낸다. 원본 오류를 보관하지 않는다. */
export class InvitationSubmissionRejected extends Error {
  constructor() {
    super("CONSOLE_INVITATION_DELIVERY_FAILED");
  }
}
