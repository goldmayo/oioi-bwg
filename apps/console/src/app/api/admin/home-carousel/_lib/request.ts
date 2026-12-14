import { requireUser } from "@oioi-bwg/server/auth/request-context";
import { AppError } from "@oioi-bwg/server/errors/app-error";
import { headers } from "next/headers";

import { getRequestAuthorization, type RequestAuthorization } from "@/server/auth/request-context";
import { assertConsoleOrigin } from "@/server/http/console-origin";
import { getRequestObservation } from "@/server/observability/request-observation";

import { getLocalConsoleSessionConfig } from "@/shared/config/console-runtime";

export async function getCarouselAuthorization(): Promise<RequestAuthorization> {
  const config = getLocalConsoleSessionConfig();
  if (!config) return getRequestAuthorization();
  const { createConsoleRequestAuthorization } =
    await import("@oioi-bwg/server/services/console-request-authorization");
  const authorize = createConsoleRequestAuthorization(config);
  const result = await authorize((await headers()).get("cookie"));
  return {
    ...result,
    decision: "authorized",
    rejectionLogged: false,
    observation: await getRequestObservation(),
  };
}

/** ACTIVE ADMIN/MFA와 origin 확인이 body 읽기보다 앞선다. */
export async function authorizeCarouselMutation(
  request: Request,
  action: "update" | "upload" | "publish" | "unpublish",
) {
  assertConsoleOrigin(request.headers);
  const authorization = await getCarouselAuthorization();
  requireUser(authorization.context);
  if (authorization.context.ability.cannot(action, "HomeCarousel")) throw new AppError("FORBIDDEN");
  return authorization;
}
