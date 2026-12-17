import { parseArgs } from "node:util";

import { requestSignupOtpSchema } from "@oioi-bwg/contracts/signup";
import { issueFirstSuper } from "@oioi-bwg/server/services/console-admin-enrollment";

import { issueLocalLink, linkOptions, runLinkCommand } from "./console-admin-link";
import { OperatorError } from "./console-mfa-operator-policy";
import { hiddenLine } from "./hidden-line";

runLinkCommand(async () => {
  const request = parseArgs({ tokens: true, options: linkOptions });
  return issueLocalLink(request, "/admin-invite", async (admin, deliver) => {
    const recipient = requestSignupOtpSchema.shape.email
      .parse(await hiddenLine("Recipient email (hidden): "))
      .toLowerCase();
    if (recipient !== (await hiddenLine("Confirm recipient (hidden): ")).trim().toLowerCase())
      throw new OperatorError("RECIPIENT_MISMATCH");
    const delivery = await issueFirstSuper(
      admin,
      {
        email: await hiddenLine("Console email (hidden): "),
        password: await hiddenLine("Console password (hidden): "),
        otp: await hiddenLine("Console TOTP (hidden): "),
      },
      recipient,
      (_email, token) => deliver(token),
    );
    if (delivery !== "submitted") throw new OperatorError("LINK_DELIVERY_FAILED");
  });
});
