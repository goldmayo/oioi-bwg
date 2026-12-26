import {
  adminCommandResultSchema,
  adminCommandSchema,
  adminOverviewSchema,
  consoleQuerySourceSchema,
} from "@oioi-bwg/contracts/console-admin";
import { AppError } from "@oioi-bwg/server/errors/app-error";
import { manageConsoleAdmins } from "@oioi-bwg/server/services/console-admin-management";

import { adminAccessConfig, adminInvitationDelivery } from "@/server/auth/admin-access";
import { jsonResponse, toErrorResponse } from "@/server/http/api-response";
import { readBoundedJsonBody } from "@/server/http/bounded-json-body";
import { assertConsoleHost, assertConsoleOrigin } from "@/server/http/console-origin";

async function handle(request: Request) {
  const config = adminAccessConfig();
  if (!config) return new Response(null, { status: 404 });
  const read = request.method === "GET";
  if (read) assertConsoleHost(request.headers);
  else assertConsoleOrigin(request.headers);
  const cookie = request.headers.get("cookie");
  if (!cookie) throw new AppError("UNAUTHENTICATED");
  const input = read
    ? {
        action: "list" as const,
        source: consoleQuerySourceSchema.parse(
          request.headers.get("X-Console-Query-Source") ?? "direct",
        ),
      }
    : adminCommandSchema.parse(await readBoundedJsonBody(request, 4096));
  const result = await manageConsoleAdmins(
    config,
    cookie,
    input,
    adminInvitationDelivery(config.baseURL),
  );
  return read
    ? jsonResponse(adminOverviewSchema, result)
    : jsonResponse(adminCommandResultSchema, result);
}

async function accounts(request: Request) {
  const response = await handle(request).catch((error: unknown) =>
    toErrorResponse(error, { route: "/api/admin/accounts" }),
  );
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
export { accounts as GET, accounts as POST };
