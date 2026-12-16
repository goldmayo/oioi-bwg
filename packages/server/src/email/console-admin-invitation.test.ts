import { generateKeyPairSync } from "node:crypto";
import { emaildataplane } from "oci-sdk";
import { afterEach, expect, it, vi } from "vitest";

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

it("발송 억제·응답 누락·SDK 오류를 성공으로 표시하거나 원문을 전달하지 않는다", async () => {
  const submit = vi
    .spyOn(emaildataplane.EmailDPClient.prototype, "submitEmail")
    .mockResolvedValueOnce({
      opcRequestId: "1",
      emailSubmittedResponse: { ...accepted, suppressedRecipients: [{ email: recipient }] },
    })
    .mockResolvedValueOnce({
      opcRequestId: "2",
      emailSubmittedResponse: { ...accepted, envelopeId: "" },
    })
    .mockRejectedValueOnce(new Error(recipient + token));
  for (let i = 0; i < 3; i++) await expect(deliver(recipient, token)).rejects.toThrow(failure);
  expect(submit).toHaveBeenCalledTimes(3);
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
  ])
    await expect(createInvitationDelivery(origin, value)(recipient, token)).rejects.toThrow(
      failure,
    );
  expect(submit).not.toHaveBeenCalled();
});
