import "server-only";

import { entityIdSchema } from "@oioi-bwg/contracts/entity-id";

import { buildDelegatedConsoleAbility } from "../auth/console-ability";
import { createConsoleSessionReader } from "../auth/console-session-reader";
import type { AuthenticatedRequestContext } from "../auth/request-context";
import { getDatabase } from "../db";
import { AppError } from "../errors/app-error";
import { findConsoleSessionFacts } from "../repositories/console-auth-session-repository";
import { isCurrentConsoleMfa } from "./console-mfa-revocation-service";

// 서버 설정으로 조직을 고정한다. Auth.js의 ADMIN 규칙과 합산하거나 실패 시 대체 인증하지 않는다.
export function createConsoleRequestAuthorization(config: {
  baseURL: string;
  secret: string;
  organizationId: string;
}) {
  const organizationId = entityIdSchema.parse(config.organizationId);
  const readSession = createConsoleSessionReader(config);
  return async (cookie: string | null) => {
    try {
      const session = await readSession(cookie);
      if (!session) throw new AppError("UNAUTHENTICATED");
      const { userId, id, token } = session;
      const facts = await findConsoleSessionFacts(getDatabase(), userId, id, token);
      if (!facts?.emailVerified || !isCurrentConsoleMfa(facts))
        throw new AppError("UNAUTHENTICATED");
      if (facts.organizationId !== organizationId || !facts.permission)
        throw new AppError("FORBIDDEN");
      const permission: unknown = JSON.parse(facts.permission);
      const ability = buildDelegatedConsoleAbility(permission);
      if (!ability.rules.length) throw new AppError("FORBIDDEN");
      const context: AuthenticatedRequestContext = { user: { id: userId }, ability };
      return { context, mfaVersion: facts.version };
    } catch (error) {
      if (error instanceof AppError) throw error;
      // DB 예외의 쿼리 인자에 세션 토큰이 포함될 수 있다.
      throw new Error("CONSOLE_AUTHORIZATION_FAILED");
    }
  };
}
