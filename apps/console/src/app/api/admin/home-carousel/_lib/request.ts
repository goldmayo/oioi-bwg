import { type RequestContext, requireUser } from "@oioi-bwg/server/auth/request-context";
import { AppError } from "@oioi-bwg/server/errors/app-error";
import { recordSensitiveDenial } from "@oioi-bwg/server/services/console-access-audit";

import { getRequestAuthorization } from "@/server/auth/request-context";
import { assertConsoleOrigin } from "@/server/http/console-origin";

/** Origin과 요청별 권한을 확인한 뒤에만 본문을 읽는다. */
export async function authorizeCarouselMutation(
  request: Request,
  permits: (ability: RequestContext["ability"]) => boolean,
) {
  assertConsoleOrigin(request.headers);
  const authorization = await getRequestAuthorization();
  requireUser(authorization.context);
  if (!permits(authorization.context.ability)) {
    const error = new AppError("FORBIDDEN");
    await recordSensitiveDenial(error, authorization.context, "content");
    throw error;
  }
  return authorization;
}
