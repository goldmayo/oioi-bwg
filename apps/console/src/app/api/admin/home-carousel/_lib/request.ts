import { requireUser } from "@oioi-bwg/server/auth/request-context";
import { AppError } from "@oioi-bwg/server/errors/app-error";

import { getRequestAuthorization } from "@/server/auth/request-context";
import { assertConsoleOrigin } from "@/server/http/console-origin";

/** ACTIVE ADMIN/MFA와 origin 확인이 body 읽기보다 앞선다. */
export async function authorizeCarouselMutation(
  request: Request,
  action: "update" | "upload" | "publish" | "unpublish",
) {
  assertConsoleOrigin(request.headers);
  const authorization = await getRequestAuthorization();
  requireUser(authorization.context);
  if (authorization.context.ability.cannot(action, "HomeCarousel")) throw new AppError("FORBIDDEN");
  return authorization;
}
