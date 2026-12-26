import "server-only";

import { common, emaildataplane } from "oci-sdk";
import { z } from "zod";
import { InvitationSubmissionRejected } from "../errors/invitation-submission-rejected";
import { isDefinitiveEmailDeliveryFailure, submitEmail } from "./oci-email-delivery";

const credentials = z.strictObject({
  tenancyId: z.string().regex(/^ocid1\.tenancy\.[a-z0-9.-]+$/),
  userId: z.string().regex(/^ocid1\.user\.[a-z0-9.-]+$/),
  fingerprint: z.string().regex(/^(?:[a-f0-9]{2}:){15}[a-f0-9]{2}$/i),
  privateKey: z.string().startsWith("-----BEGIN ").includes("PRIVATE KEY-----"),
  region: z.string().min(1),
  compartmentId: z.string().regex(/^ocid1\.compartment\.[a-z0-9.-]+$/),
  senderAddress: z.email(),
});

// 전용 서명 키만 사용한다. 인스턴스 인증과 자동 재시도는 사용하지 않는다.
function mailer(raw: string | undefined) {
  const config = credentials.parse(JSON.parse(raw ?? "null"));
  const region = common.Region.values().find((item) => item.regionId === config.region);
  if (!region) throw new Error("Invalid email region");
  const authenticationDetailsProvider = new common.SimpleAuthenticationDetailsProvider(
    config.tenancyId,
    config.userId,
    config.fingerprint,
    config.privateKey,
    null,
    region,
  );
  const client = new emaildataplane.EmailDPClient(
    { authenticationDetailsProvider },
    { retryConfiguration: common.NoRetryConfigurationDetails },
  );
  return {
    client,
    sender: { compartmentId: config.compartmentId, senderAddress: { email: config.senderAddress } },
  };
}

export function createInvitationDelivery(origin: string, raw: string | undefined) {
  const url = new URL(origin);
  if (
    url.protocol !== "https:" ||
    url.origin !== origin ||
    ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)
  )
    throw new Error("Invalid Console origin");
  return async (email: string, token: string) => {
    const link = new URL("/admin-invite", url);
    link.hash = new URLSearchParams({ token }).toString();
    let transport: ReturnType<typeof mailer>;
    try {
      transport = mailer(raw);
    } catch {
      // 설정 원문을 노출하지 않고 제출 전 실패만 확정한다.
      throw new InvitationSubmissionRejected();
    }
    const result = await submitEmail(
      transport.client,
      {
        to: email,
        subject: "어이어이바위게 관리자 초대",
        text: `관리자 초대가 도착했어요. 아래 링크에서 비밀번호와 2단계 인증을 설정해 주세요.\n\n${link.href}\n\n예상하지 못한 초대라면 이 메일을 무시해 주세요.`,
      },
      transport.sender,
    ).catch((error: unknown) => {
      if (isDefinitiveEmailDeliveryFailure(error)) throw new InvitationSubmissionRejected();
      // 타임아웃·서버 오류 등은 제출 여부를 단정할 수 없다. SDK 원문은 남기지 않는다.
      throw new Error("CONSOLE_INVITATION_DELIVERY_FAILED");
    });
    if (result.suppressedRecipients.length) throw new InvitationSubmissionRejected();
    if (!result.messageId || !result.envelopeId)
      throw new Error("CONSOLE_INVITATION_DELIVERY_FAILED");
  };
}
