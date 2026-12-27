import {
  adminAccessSchema,
  enrollmentSchema,
  recoverySetupSchema,
} from "@oioi-bwg/contracts/console-admin";
import { entityIdSchema } from "@oioi-bwg/contracts/entity-id";
import { AppError } from "@oioi-bwg/server/errors/app-error";
import {
  beginAdminEnrollment,
  completeAdminEnrollment,
} from "@oioi-bwg/server/services/console-admin-enrollment";
import {
  beginAdminRecovery,
  completeAdminRecovery,
} from "@oioi-bwg/server/services/console-admin-recovery";
import {
  beginConsoleLogin,
  completeConsoleLogin,
  consoleCookieNames,
  logoutConsoleAdmin,
} from "@oioi-bwg/server/services/console-login-service";

import { adminAccessConfig } from "@/server/auth/admin-access";
import { ConsoleMfaRateLimited, reserveConsoleMfaAttempt } from "@/server/auth/console-mfa-limiter";
import { jsonResponse, toErrorResponse } from "@/server/http/api-response";
import { readBoundedJsonBody } from "@/server/http/bounded-json-body";
import { assertConsoleOrigin } from "@/server/http/console-origin";
import { PUSH_INSTALLATION_COOKIE } from "@/server/notifications/push-cookie";

const limitKind = {
  login: "login",
  verify: "mfa",
  enroll: "enrollment",
  complete: "enrollment",
  recover: "recovery",
  replaceMfa: "recovery",
} as const;

// 서명 검증에는 Better Auth가 발급한 URL 인코딩 상태의 쿠키 값이 필요하다.
function cookieValue(cookie: string | null, name: string) {
  const matches = cookie
    ?.split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith(name + "="));
  if (matches?.length !== 1) return undefined;
  return matches[0]!.slice(name.length + 1);
}

function challengeValue(cookie: string | null, name: string) {
  const pending = cookieValue(cookie, name);
  if (!pending) throw new AppError("UNAUTHENTICATED");
  return pending;
}

async function handle(request: Request) {
  const config = adminAccessConfig();
  if (!config) return new Response(null, { status: 404 });
  assertConsoleOrigin(request.headers);
  const body = adminAccessSchema.parse(await readBoundedJsonBody(request, 4096));
  const names = consoleCookieNames(config.baseURL);
  const cookie = request.headers.get("cookie");
  const installationId = entityIdSchema.safeParse(
    cookieValue(cookie, PUSH_INSTALLATION_COOKIE),
  ).data;
  const empty = new Response(null, { status: 204 });
  const clear = (name: string) =>
    empty.headers.append(
      "Set-Cookie",
      name +
        "=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax" +
        (config.baseURL.startsWith("https:") ? "; Secure" : ""),
    );
  if (body.action === "logout") {
    await logoutConsoleAdmin(config, cookie, installationId, cookieValue(cookie, names.challenge));
    clear(PUSH_INSTALLATION_COOKIE);
    clear(names.session);
    clear(names.challenge);
    return empty;
  }
  const key =
    "token" in body
      ? body.token
      : body.action === "login"
        ? body.email
        : challengeValue(cookie, names.challenge);
  const refund = await reserveConsoleMfaAttempt(
    key,
    request.headers,
    config.organizationId,
    limitKind[body.action],
  );
  let response = empty;
  switch (body.action) {
    case "recover":
      response = jsonResponse(
        recoverySetupSchema,
        await beginAdminRecovery(config, body.token, body.password),
      );
      break;
    case "replaceMfa":
      await completeAdminRecovery(config, body.token, body);
      break;
    case "enroll":
      response = jsonResponse(enrollmentSchema, await beginAdminEnrollment(config, body.token));
      break;
    case "complete":
      await completeAdminEnrollment(config, body.token, body);
      break;
    case "login":
      empty.headers.append(
        "Set-Cookie",
        await beginConsoleLogin(config, body.email, body.password),
      );
      break;
    case "verify":
      empty.headers.append(
        "Set-Cookie",
        await completeConsoleLogin(config, key, body.otp, { cookie, installationId }),
      );
      clear(PUSH_INSTALLATION_COOKIE);
      clear(names.challenge);
  }
  await refund();
  return response;
}

export async function POST(request: Request) {
  const response = await handle(request).catch((error: unknown) => {
    if (error instanceof ConsoleMfaRateLimited) {
      const limited = toErrorResponse(new AppError("OTP_RATE_LIMITED"));
      limited.headers.set("Retry-After", String(error.retryAfterSeconds));
      return limited;
    }
    return toErrorResponse(error, { route: "/api/admin/access" });
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
