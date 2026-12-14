import "server-only";

import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";

import { getDatabase } from "../db";
import { consoleAuthSchema } from "../db/schema";

export function createConsoleSessionReader({
  baseURL,
  secret,
}: {
  baseURL: string;
  secret: string;
}) {
  if (secret.length < 32) throw new Error("Invalid Console secret");
  const auth = betterAuth({
    baseURL,
    secret,
    logger: { disabled: true },
    advanced: { cookiePrefix: "oioi-console" },
    database: drizzleAdapter(getDatabase(), { provider: "pg", schema: consoleAuthSchema }),
    session: { deferSessionRefresh: true, cookieCache: { enabled: false } },
  });

  // 인스턴스만 공유한다. 요청의 세션·권한은 캐시하거나 갱신하지 않는다.
  return async (cookie: string | null) => {
    if (!cookie) return null;
    const result = await auth.api.getSession({
      headers: new Headers({ cookie }),
      query: { disableCookieCache: true, disableRefresh: true },
    });
    if (!result || result.session.userId !== result.user.id) return null;
    return result.session;
  };
}
