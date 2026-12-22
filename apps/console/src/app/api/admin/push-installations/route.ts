import { consolePolicy } from "@oioi-bwg/authorization";
import {
  pushInstallationInputSchema,
  pushInstallationSchema,
} from "@oioi-bwg/contracts/notification";
import { AppError } from "@oioi-bwg/server/errors/app-error";
import { registerPushInstallation } from "@oioi-bwg/server/services/push-installation-service";
import { cookies } from "next/headers";

import { jsonResponse, parseJsonRequest } from "@/server/http/api-response";
import { notificationRoute } from "@/server/http/notification-route";
import { PUSH_INSTALLATION_COOKIE } from "@/server/notifications/push-cookie";

import { getConsoleOrigin } from "@/shared/config/console-runtime";

export async function PUT(request: Request) {
  return notificationRoute(
    request,
    "/api/admin/push-installations",
    async (ctx, { mfaVersion, expiresAt }) => {
      if (process.env.CONSOLE_PUSH_ENABLED !== "true") throw new AppError("FORBIDDEN");
      if (!mfaVersion || !expiresAt || !ctx.user) throw new AppError("UNAUTHENTICATED");
      if (!consolePolicy.canManage(ctx.ability)) throw new AppError("FORBIDDEN");
      const input = await parseJsonRequest(request, pushInstallationInputSchema);
      const result = await registerPushInstallation(ctx, input.fid, {
        mfaVersion,
        expiresAt,
      });
      (await cookies()).set(PUSH_INSTALLATION_COOKIE, result.id, {
        httpOnly: true,
        secure: getConsoleOrigin().startsWith("https:"),
        sameSite: "lax",
        path: "/",
        expires: new Date(expiresAt),
      });
      return jsonResponse(pushInstallationSchema, result, {
        headers: { "Cache-Control": "no-store" },
      });
    },
  );
}
