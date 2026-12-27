import { consolePolicy } from "@oioi-bwg/authorization";
import { entityIdSchema } from "@oioi-bwg/contracts/entity-id";
import {
  pushInstallationInputSchema,
  pushInstallationSchema,
} from "@oioi-bwg/contracts/notification";
import { AppError } from "@oioi-bwg/server/errors/app-error";
import {
  registerPushInstallation,
  unregisterPushInstallation,
} from "@oioi-bwg/server/services/push-installation-service";
import { cookies } from "next/headers";

import { jsonResponse, parseJsonRequest } from "@/server/http/api-response";
import { notificationRoute } from "@/server/http/notification-route";
import { PUSH_INSTALLATION_COOKIE } from "@/server/notifications/push-cookie";

import { getConsoleOrigin } from "@/shared/config/console-runtime";

const route = "/api/admin/push-installations";

export async function PUT(request: Request) {
  return notificationRoute(request, route, async (ctx, { mfaVersion, expiresAt }) => {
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
  });
}

export async function DELETE(request: Request) {
  return notificationRoute(request, route, async (ctx) => {
    if (!ctx.user) throw new AppError("UNAUTHENTICATED");
    if (!consolePolicy.canManage(ctx.ability)) throw new AppError("FORBIDDEN");
    const store = await cookies();
    const cookie = store.get(PUSH_INSTALLATION_COOKIE);
    if (cookie) {
      const id = entityIdSchema.safeParse(cookie.value);
      if (id.success) await unregisterPushInstallation(ctx, id.data);
      store.delete(PUSH_INSTALLATION_COOKIE);
    }
    return new Response(null, { status: 204 });
  });
}
