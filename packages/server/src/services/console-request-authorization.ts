import "server-only";

import { waveformPolicy } from "@oioi-bwg/authorization";
import { SYSTEM_ROLE } from "@oioi-bwg/contracts/authorization";
import { entityIdSchema } from "@oioi-bwg/contracts/entity-id";

import {
  readDelegatedAbility,
  buildSuperAdminAbility,
  createOperatorContext,
} from "../auth/console-ability";
import { createConsoleSessionReader } from "../auth/console-session-reader";
import type { AuthenticatedRequestContext } from "../auth/request-context";
import { getDatabase, type DbExecutor } from "../db";
import { AppError } from "../errors/app-error";
import { findConsoleSessionFacts } from "../repositories/console-auth-session-repository";
import { isCurrentConsoleMfa } from "./console-mfa-revocation-service";

type SessionFacts = NonNullable<Awaited<ReturnType<typeof findConsoleSessionFacts>>>;

function requireMemberAbility(facts: SessionFacts, userId: string) {
  if (!facts.memberRole) throw new AppError("FORBIDDEN");
  if (facts.memberRole === SYSTEM_ROLE.SUPER_ADMIN) {
    if (facts.firstSuperId !== userId) throw new AppError("FORBIDDEN");
    return buildSuperAdminAbility();
  }
  const ability = readDelegatedAbility(facts.memberRole, facts.permission);
  if (!ability) throw new AppError("FORBIDDEN");
  return ability;
}

async function authorize(
  db: DbExecutor,
  organizationId: string,
  userId: string,
  id: string,
  token?: string,
) {
  const facts = await findConsoleSessionFacts(db, userId, id, token);
  if (!facts?.emailVerified || !isCurrentConsoleMfa(facts)) throw new AppError("UNAUTHENTICATED");
  if (facts.organizationId !== organizationId) throw new AppError("FORBIDDEN");
  const ability = requireMemberAbility(facts, userId);
  const context: AuthenticatedRequestContext = { user: { id: userId }, ability, organizationId };
  return { context, mfaVersion: facts.version, consoleSession: { id, organizationId } };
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
  if (!waveformPolicy.canApproveOperator(ability)) throw new AppError("FORBIDDEN");
  return createOperatorContext(accountId, organizationId);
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
