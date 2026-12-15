import "server-only";

import { entityIdSchema } from "@oioi-bwg/contracts/entity-id";

import { delegatedRoleName } from "@oioi-bwg/contracts/console-admin";
import {
  buildDelegatedConsoleAbility,
  buildSuperAdminAbility,
  createOperatorContext,
} from "../auth/console-ability";
import { createConsoleSessionReader } from "../auth/console-session-reader";
import type { AuthenticatedRequestContext } from "../auth/request-context";
import { getDatabase, type DbExecutor } from "../db";
import { AppError } from "../errors/app-error";
import { findConsoleSessionFacts } from "../repositories/console-auth-session-repository";
import { isCurrentConsoleMfa } from "./console-mfa-revocation-service";

async function authorize(
  db: DbExecutor,
  organizationId: string,
  userId: string,
  id: string,
  token?: string,
) {
  const facts = await findConsoleSessionFacts(db, userId, id, token);
  if (!facts?.emailVerified || !isCurrentConsoleMfa(facts)) throw new AppError("UNAUTHENTICATED");
  if (facts.organizationId !== organizationId || !facts.memberRole) throw new AppError("FORBIDDEN");
  const ability =
    facts.memberRole === "super_admin" && facts.firstSuperId === userId
      ? buildSuperAdminAbility()
      : delegatedAbility(facts.memberRole, facts.permission);
  const context: AuthenticatedRequestContext = { user: { id: userId }, ability };
  return { context, mfaVersion: facts.version, consoleSession: { id, organizationId } };
}

function delegatedAbility(role: string, permission: string | null) {
  const name = delegatedRoleName.safeParse(role);
  if (!permission || !name.success || name.data !== role) throw new AppError("FORBIDDEN");
  let parsed: unknown;
  try {
    parsed = JSON.parse(permission);
  } catch {
    throw new AppError("FORBIDDEN");
  }
  const ability = buildDelegatedConsoleAbility(parsed);
  if (!ability.rules.length) throw new AppError("FORBIDDEN");
  return ability;
}

export async function authorizeOperatorAccount(
  db: DbExecutor,
  organizationId: string,
  accountId: string,
  mfaVersion: number,
  consoleSessionId: string,
) {
  const current = await authorize(db, organizationId, accountId, consoleSessionId);
  if (current.mfaVersion !== mfaVersion) throw new AppError("UNAUTHENTICATED");
  const { ability } = current.context;
  if (ability.cannot("read", "WaveformSource") || ability.cannot("register", "WaveformSource"))
    throw new AppError("FORBIDDEN");
  return createOperatorContext(accountId);
}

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
      const result = await authorize(getDatabase(), organizationId, userId, id, token);
      return { ...result, expiresAt: session.expiresAt.toISOString() };
    } catch (error) {
      if (error instanceof AppError) throw error;
      // DB 예외의 쿼리 인자에 세션 토큰이 포함될 수 있다.
      throw new Error("CONSOLE_AUTHORIZATION_FAILED");
    }
  };
}
