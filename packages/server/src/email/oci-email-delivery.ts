import "server-only";

import * as oci from "oci-sdk";

export interface OutboundEmail {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export type EmailDeliveryResult = {
  mode: "dev" | "oci";
  messageId: string | null;
  envelopeId: string | null;
  suppressedRecipients: string[];
  opcRequestId: string | null;
};

let clientPromise: Promise<oci.emaildataplane.EmailDPClient> | undefined;

async function getClient() {
  if (!clientPromise) {
    clientPromise = new oci.common.InstancePrincipalsAuthenticationDetailsProviderBuilder()
      .build()
      .then((authenticationDetailsProvider) => {
        const client = new oci.emaildataplane.EmailDPClient({ authenticationDetailsProvider });
        const region = process.env.OCI_EMAIL_REGION;
        if (region) client.regionId = region;
        return client;
      });
  }
  return clientPromise!;
}

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required for OCI email delivery`);
  return value;
}

/** OCI Email Delivery 또는 local no-send 경계로 메일을 제출한다. */
export async function sendEmail(email: OutboundEmail): Promise<EmailDeliveryResult> {
  const appEnvironment = process.env.NEXT_PUBLIC_APP_ENV;
  if (appEnvironment !== "local" && appEnvironment !== "production") {
    throw new Error("NEXT_PUBLIC_APP_ENV must be local or production.");
  }
  const mode = process.env.EMAIL_DELIVERY_MODE ?? (appEnvironment === "production" ? "oci" : "dev");
  if (mode === "dev") {
    if (appEnvironment === "production") {
      throw new Error("dev email delivery is not allowed in production");
    }
    return {
      mode,
      messageId: null,
      envelopeId: null,
      suppressedRecipients: [],
      opcRequestId: null,
    };
  }
  if (mode !== "oci") throw new Error("EMAIL_DELIVERY_MODE must be dev or oci");

  return submitEmail(await getClient(), email, {
    compartmentId: required("OCI_EMAIL_COMPARTMENT_OCID"),
    senderAddress: {
      email: required("OCI_EMAIL_SENDER_ADDRESS"),
      name: process.env.OCI_EMAIL_SENDER_NAME,
    },
  });
}

export async function submitEmail(
  client: oci.emaildataplane.EmailDPClient,
  email: OutboundEmail,
  sender: oci.emaildataplane.models.SubmitEmailDetails["sender"],
): Promise<EmailDeliveryResult> {
  const response = await client.submitEmail({
    submitEmailDetails: {
      sender,
      recipients: { to: [{ email: email.to }] },
      subject: email.subject,
      bodyText: email.text,
      bodyHtml: email.html,
    },
  });

  return {
    mode: "oci",
    messageId: response.emailSubmittedResponse.messageId,
    envelopeId: response.emailSubmittedResponse.envelopeId,
    suppressedRecipients: response.emailSubmittedResponse.suppressedRecipients.map(
      ({ email }) => email,
    ),
    opcRequestId: response.opcRequestId ?? null,
  };
}

/** OCI 오류가 실제 미제출로 확정되는 4xx 거부인지 판별한다. */
export function isDefinitiveEmailDeliveryFailure(error: unknown) {
  return error instanceof oci.common.OciError && error.statusCode >= 400 && error.statusCode < 500;
}
