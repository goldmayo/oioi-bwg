import "server-only";

import { sendEmail } from "./oci-email-delivery";

// 링크 수신 화면이 준비된 뒤 서버 배포 설정의 주소만 연결한다.
export function createInvitationDelivery(enrollmentURL: string) {
  const url = new URL(enrollmentURL);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash)
    throw new Error("Invalid enrollment URL");
  return async (email: string, token: string) => {
    const link = new URL(url);
    link.hash = new URLSearchParams({ token }).toString();
    const result = await sendEmail({
      to: email,
      subject: "어이어이바위게 관리자 초대",
      text: `관리자 초대가 도착했어요. 아래 링크에서 비밀번호와 2단계 인증을 설정해 주세요.\n\n${link.href}\n\n예상하지 못한 초대라면 이 메일을 무시해 주세요.`,
    });
    if (result.suppressedRecipients.includes(email))
      throw new Error("CONSOLE_INVITATION_SUPPRESSED");
  };
}
