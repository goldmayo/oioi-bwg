import { parseArgs } from "node:util";

import { entityIdSchema } from "@oioi-bwg/contracts/entity-id";
import { issueAdminRecovery } from "@oioi-bwg/server/services/console-admin-recovery";

import { issueLocalLink, linkOptions, runLinkCommand } from "./console-admin-link";
import { OperatorError } from "./console-mfa-operator-policy";
import { hiddenLine } from "./hidden-line";

runLinkCommand(async () => {
  const request = parseArgs({
    tokens: true,
    options: {
      ...linkOptions,
      "account-id": { type: "string" },
      "expected-version": { type: "string" },
      "request-id": { type: "string" },
      "identity-verified": { type: "boolean" },
    },
  });
  const { values } = request;
  const account = entityIdSchema.safeParse(values["account-id"]);
  const evidence = entityIdSchema.safeParse(values["request-id"]);
  const version = values["expected-version"];
  if (
    !account.success ||
    !evidence.success ||
    !values["identity-verified"] ||
    !values.keys ||
    !version ||
    !/^[1-9]\d{0,9}$/.test(version) ||
    Number(version) > 2_147_483_647
  )
    throw new OperatorError("INVALID_REQUEST");

  return issueLocalLink(request, "/admin-recover", async (admin, deliver) => {
    const confirmed = await hiddenLine("Confirm account UUID (hidden): ");
    if (confirmed.trim().toLowerCase() !== account.data)
      throw new OperatorError("CONFIRMATION_MISMATCH");
    await issueAdminRecovery(
      admin,
      {
        accountId: account.data,
        expectedVersion: Number(version),
        requestId: evidence.data,
        operatorUid: process.getuid!(),
      },
      deliver,
    );
  });
});
