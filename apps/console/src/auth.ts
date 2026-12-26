import { entityIdSchema } from "@oioi-bwg/contracts/entity-id";
import { AppError } from "@oioi-bwg/server/errors/app-error";
import { recordAuthJsLogin } from "@oioi-bwg/server/services/console-login-service";
import { releasePushInstallation } from "@oioi-bwg/server/services/push-installation-service";
import { cookies, headers } from "next/headers";
import NextAuth, { AuthError, CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { z } from "zod";

import { authenticateConsole } from "@/server/auth/authenticate-console";
import { ConsoleMfaRateLimited, reserveConsoleMfaAttempt } from "@/server/auth/console-mfa-limiter";
import { consoleSessionCallbacks, hasConsoleMfaProof } from "@/server/auth/console-session";
import { assertConsoleOrigin } from "@/server/http/console-origin";
import { PUSH_INSTALLATION_COOKIE } from "@/server/notifications/push-cookie";
import { reportAuthError } from "@/server/observability/auth-error-reporter";
import { getRequestObservation } from "@/server/observability/request-observation";

import {
  getConsoleCookies,
  getConsoleOrigin,
  getConsoleRuntimeConfig,
  isLegacyConsoleAuthEnabled,
} from "@/shared/config/console-runtime";

// Console은 Web과 별도 프로세스다. Auth.js URL 추론도 명시적 설정에 고정한다.
process.env.AUTH_URL = getConsoleOrigin();

export class LoginRateLimited extends CredentialsSignin {
  code = "rate_limited";
  constructor(readonly retryAfterSeconds: number) {
    super();
  }
}

const credentialsSchema = z.object({
  email: z.email(),
  password: z.string().min(1),
  otp: z.string().regex(/^\d{6}$/),
});

const {
  auth,
  handlers,
  signIn: authSignIn,
  signOut: authSignOut,
} = NextAuth(async () => {
  if (!isLegacyConsoleAuthEnabled()) throw new AppError("FORBIDDEN");
  const observation = await getRequestObservation();
  const config = getConsoleRuntimeConfig();
  return {
    secret: config.secret,
    trustHost: true,
    cookies: getConsoleCookies(config.origin),
    pages: { signIn: "/admin-login" },
    logger: { error: (error) => reportAuthError(error, observation) },
    providers: [
      Credentials({
        credentials: {
          email: { label: "Email", type: "email" },
          password: { label: "Password", type: "password" },
          otp: { label: "OTP", type: "text" },
        },
        async authorize(credentials, request) {
          const parsed = credentialsSchema.safeParse(credentials);
          if (!parsed.success) return null;

          const refund = await reserveConsoleMfaAttempt(
            parsed.data.email,
            request.headers,
            null,
            "login",
          ).catch((error: unknown) => {
            if (error instanceof ConsoleMfaRateLimited)
              throw new LoginRateLimited(error.retryAfterSeconds);
            throw error;
          });
          const identity = await authenticateConsole(
            parsed.data.email,
            parsed.data.password,
            parsed.data.otp,
          );
          if (identity) await refund();
          return identity;
        },
      }),
    ],
    session: { strategy: "jwt", maxAge: 8 * 60 * 60 },
    callbacks: {
      ...consoleSessionCallbacks,
      redirect({ url }) {
        const target = new URL(url, config.origin);
        return target.origin === config.origin ? target.href : config.origin;
      },
    },
    events: {
      async signIn({ user }) {
        // 첫 로그인에서만 기록한다. 세션 재조회나 이 브라우저의 푸시 등록 여부와 무관하다.
        if (user.id && hasConsoleMfaProof(user)) {
          try {
            await recordAuthJsLogin(user.id);
          } catch {
            reportAuthError(new Error("Console login audit failed"), observation);
          }
        }
        try {
          const store = await cookies();
          const id = entityIdSchema.safeParse(store.get(PUSH_INSTALLATION_COOKIE)?.value);
          if (!id.success) return;
          const previous = await auth();
          if (previous?.user?.id) await releasePushInstallation(previous.user.id, id.data);
          store.delete(PUSH_INSTALLATION_COOKIE);
        } catch {
          reportAuthError(new Error("Push account switch cleanup failed"), observation);
        }
      },
      async signOut(message) {
        try {
          const store = await cookies();
          if (!store.has(PUSH_INSTALLATION_COOKIE)) return;
          const id = entityIdSchema.safeParse(store.get(PUSH_INSTALLATION_COOKIE)?.value);
          const accountId = entityIdSchema.safeParse(
            "token" in message ? message.token?.sub : undefined,
          );
          if (id.success && accountId.success)
            await releasePushInstallation(accountId.data, id.data);
          store.delete(PUSH_INSTALLATION_COOKIE);
        } catch {
          reportAuthError(new Error("Push logout cleanup failed"), observation);
        }
      },
    },
  };
});

export { auth, handlers };

/** 기존 feature Action은 FormData만 전달하고 request/Auth.js 경계는 이 adapter가 소유한다. */
export async function signIn(formData: FormData) {
  if (!isLegacyConsoleAuthEnabled()) throw new AppError("FORBIDDEN");
  try {
    assertConsoleOrigin(await headers());
    // 성공 시 쿠키를 발급하고 반환한다. 폼은 redirect 예외 없이 고정된 관리 화면으로 이동한다.
    await authSignIn("credentials", {
      email: formData.get("email"),
      password: formData.get("password"),
      otp: formData.get("otp"),
      redirectTo: "/admin",
      redirect: false,
    });
  } catch (error) {
    if (error instanceof LoginRateLimited) {
      return {
        error: "요청 횟수를 초과했습니다. 잠시 후 다시 시도해 주세요.",
        code: "RATE_LIMITED",
        retryAfterSeconds: error.retryAfterSeconds,
      };
    }
    if (error instanceof AppError && error.code === "FORBIDDEN")
      return { error: "요청 출처를 확인할 수 없습니다." };
    if (error instanceof AuthError && error.type === "CredentialsSignin")
      return { error: "인증 정보를 확인해주세요." };
    throw error;
  }
}

export async function signOut() {
  if (!isLegacyConsoleAuthEnabled()) throw new AppError("FORBIDDEN");
  assertConsoleOrigin(await headers());
  await authSignOut({ redirectTo: "/admin-login" });
}
