import "server-only";

import { betterAuth } from "better-auth";
import { createCookieGetter } from "better-auth/cookies";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { isAPIError } from "better-auth/api";
import { twoFactor } from "better-auth/plugins";

import type { Transaction } from "../db";
import { createEntityId } from "../db/entity-id";
import { consoleAuthSchema } from "../db/schema";
import { AppError } from "../errors/app-error";
import { consolePassword } from "./console-credential-migration";

export type ConsoleLoginConfig = {
  baseURL: string;
  secret: string;
  organizationId: string;
  mfaKey: Uint8Array;
};
export const challengeSeconds = 600;

export function consoleCookieNames(baseURL: string) {
  const cookie = createCookieGetter({ baseURL, advanced: { cookiePrefix: "oioi-console" } });
  return { challenge: cookie("two_factor").name, session: cookie("session_token").name };
}

// HTTP handler를 노출하지 않는다. 기존 세션·신뢰 기기·임의 요청 헤더는 전달하지 않는다.
function forTransaction(tx: Transaction, config: ConsoleLoginConfig, expectedHash?: string | null) {
  if (config.secret.length < 32 || config.secret === Buffer.from(config.mfaKey).toString("base64"))
    throw new Error("Invalid Console secret");
  return betterAuth({
    baseURL: config.baseURL,
    secret: config.secret,
    logger: { disabled: true },
    advanced: { cookiePrefix: "oioi-console", database: { generateId: createEntityId } },
    session: {
      expiresIn: 8 * 60 * 60,
      disableSessionRefresh: true,
      cookieCache: { enabled: false },
    },
    database: drizzleAdapter(tx, { provider: "pg", schema: consoleAuthSchema, transaction: false }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      requireEmailVerification: true,
      password: {
        hash: consolePassword.hash,
        verify: async (input) =>
          (await consolePassword.verify(input)) && input.hash === expectedHash,
      },
    },
    account: { accountLinking: { enabled: false } },
    plugins: [twoFactor({ twoFactorCookieMaxAge: challengeSeconds })],
  });
}

function issuedCookie(headers: Headers, name: string) {
  const line = headers
    .getSetCookie()
    .find((value) => value.startsWith(name + "=") && !value.startsWith(name + "=;"));
  if (!line) throw new AppError("UNAUTHENTICATED");
  return { line, value: line.slice(name.length + 1).split(";")[0]! };
}

export async function beginPasswordCheck(
  tx: Transaction,
  config: ConsoleLoginConfig,
  email: string,
  password: string,
  expectedHash: string | null,
) {
  const auth = forTransaction(tx, config, expectedHash);
  const result = await auth.api
    .signInEmail({ body: { email, password }, returnHeaders: true })
    .catch((error: unknown) => {
      if (
        isAPIError(error) &&
        ["INVALID_EMAIL_OR_PASSWORD", "INVALID_EMAIL", "EMAIL_NOT_VERIFIED"].includes(
          error.body?.code ?? "",
        )
      )
        throw new AppError("UNAUTHENTICATED");
      throw error;
    });
  if (!("twoFactorRedirect" in result.response && result.response.twoFactorRedirect))
    throw new AppError("UNAUTHENTICATED");
  const context = await auth.$context;
  return issuedCookie(result.headers, context.createAuthCookie("two_factor").name);
}

export async function verifyConsoleTotp(
  tx: Transaction,
  config: ConsoleLoginConfig,
  challenge: string,
  code: string,
) {
  const auth = forTransaction(tx, config);
  const context = await auth.$context;
  const name = context.createAuthCookie("two_factor").name;
  try {
    const result = await auth.api.verifyTOTP({
      body: { code, trustDevice: false },
      headers: new Headers({ cookie: name + "=" + challenge }),
      returnHeaders: true,
    });
    const session = issuedCookie(result.headers, context.authCookies.sessionToken.name);
    return {
      status: "verified" as const,
      token: result.response.token,
      userId: result.response.user.id,
      session: session.line,
    };
  } catch (error) {
    // 예상한 인증 거절만 정상 반환해 플러그인의 실패 횟수와 계정 잠금을 커밋한다.
    if (isAPIError(error)) {
      switch (error.body?.code) {
        case "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE":
        case "ACCOUNT_TEMPORARILY_LOCKED":
          return { status: "limited" as const };
        case "INVALID_CODE":
        case "INVALID_TWO_FACTOR_COOKIE":
          return { status: "denied" as const };
      }
    }
    throw error;
  }
}
