import { generateKeyPairSync } from "node:crypto";
import { common, emaildataplane } from "oci-sdk";
import { afterEach, expect, it, vi } from "vitest";

import { InvitationSubmissionRejected } from "../errors/invitation-submission-rejected";
import { createInvitationDelivery } from "./console-admin-invitation";

const origin = "https://console.example.com";
const recipient = "invitee@example.com";
const token = "one-time.token";
const settings = {
  tenancyId: "ocid1.tenancy.oc1..fixture",
  userId: "ocid1.user.oc1..fixture",
  compartmentId: "ocid1.compartment.oc1..fixture",
  senderAddress: "sender@example.com",
  region: "ap-osaka-1",
  fingerprint: Array<string>(16).fill("ab").join(":"),
  privateKey: generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({
    type: "pkcs8",
    format: "pem",
  }),
};
const deliver = createInvitationDelivery(origin, JSON.stringify(settings));
const accepted = { messageId: "message", envelopeId: "envelope", suppressedRecipients: [] };
const failure = /^CONSOLE_INVITATION_DELIVERY_FAILED$/;
afterEach(() => {
  vi.restoreAllMocks();
});

it("서버가 지정한 발신자와 HTTPS 등록 링크로 한 번만 제출하고 토큰은 fragment에만 둔다", async () => {
  const submit = vi
    .spyOn(emaildataplane.EmailDPClient.prototype, "submitEmail")
    .mockResolvedValue({ opcRequestId: "fixture", emailSubmittedResponse: accepted });
  await deliver(recipient, token);
  expect(submit).toHaveBeenCalledTimes(1);
  const { submitEmailDetails: message } = submit.mock.calls[0]![0];
  expect(message.sender).toEqual({
    compartmentId: settings.compartmentId,
    senderAddress: { email: settings.senderAddress },
  });
  expect(message.recipients).toEqual({ to: [{ email: recipient }] });
  expect(message.bodyText?.split("\n\n")[1]).toBe(origin + "/admin-invite#token=" + token);
  expect(message.bodyText?.split(token)).toHaveLength(2);
});

it.each([
  "http://console.example.com",
  "https://localhost",
  origin + "/path",
  origin + "?next=x",
  "https://name@console.example.com",
])("허용하지 않은 등록 주소 %s", (value) => {
  expect(() => createInvitationDelivery(value, undefined)).toThrow("Invalid Console origin");
});

function ociError(status: number) {
  return new common.OciError(
    status,
    "fixture",
    recipient + token,
    null,
    "email",
    "submitEmail",
    "",
    "",
    "",
  );
}

it.each([
  {
    reason: "수신 억제",
    response: { ...accepted, suppressedRecipients: [{ email: recipient }] },
    rejected: true,
  },
  { reason: "OCI 거절", response: ociError(403), rejected: true },
  { reason: "envelope ID 누락", response: { ...accepted, envelopeId: "" }, rejected: false },
  { reason: "message ID 누락", response: { ...accepted, messageId: "" }, rejected: false },
  { reason: "서버 장애", response: ociError(503), rejected: false },
  { reason: "통신 실패", response: new Error(recipient + token), rejected: false },
])("$reason 시 원문 없이 미제출 확정 여부를 구분한다", async ({ response, rejected }) => {
  const submit = vi.spyOn(emaildataplane.EmailDPClient.prototype, "submitEmail");
  if (response instanceof Error) submit.mockRejectedValue(response);
  else submit.mockResolvedValue({ opcRequestId: "fixture", emailSubmittedResponse: response });
  const result = deliver(recipient, token);
  await expect(result).rejects.toThrow(failure);
  if (rejected) await expect(result).rejects.toBeInstanceOf(InvitationSubmissionRejected);
  else await expect(result).rejects.not.toBeInstanceOf(InvitationSubmissionRejected);
  expect(submit).toHaveBeenCalledTimes(1);
});

it("불완전한 설정이나 알 수 없는 리전에서 발송하지 않는다", async () => {
  const submit = vi
    .spyOn(emaildataplane.EmailDPClient.prototype, "submitEmail")
    .mockRejectedValue(new Error("unexpected"));
  for (const value of [
    undefined,
    "{private",
    "{}",
    JSON.stringify({ ...settings, region: "unknown" }),
    JSON.stringify({ ...settings, extra: "secret" }),
  ]) {
    const result = createInvitationDelivery(origin, value)(recipient, token);
    await expect(result).rejects.toThrow(failure);
    await expect(result).rejects.toBeInstanceOf(InvitationSubmissionRejected);
  }
  expect(submit).not.toHaveBeenCalled();
});
