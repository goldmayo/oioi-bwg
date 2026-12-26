import "server-only";

import { createMongoAbility } from "@casl/ability";
import { delegatedPermissions, storedRoleName } from "@oioi-bwg/contracts/console-admin";
import { ACTION, SUBJECT, OPERATOR_ACTIONS } from "@oioi-bwg/contracts/authorization";
import type { AuthenticatedRequestContext } from "./request-context";
import type { AppAbility } from "./ability";

const delegatedSubjects = delegatedPermissions.keyof().options;

export function createOperatorContext(
  accountId: string,
  organizationId: string | null,
): AuthenticatedRequestContext {
  const ability = buildDelegatedConsoleAbility({ [SUBJECT.WAVEFORM_SOURCE]: OPERATOR_ACTIONS });
  return { user: { id: accountId }, ability, organizationId, channel: "operator" };
}

export function buildSuperAdminAbility(): AppAbility {
  return createMongoAbility<AppAbility>([{ action: ACTION.MANAGE, subject: SUBJECT.ALL }]);
}

/** 이전 도구와 실제 요청에서 동일한 조직 역할을 허용한다. */
export function readDelegatedAbility(role: string, permission: string | null) {
  if (!permission || !storedRoleName.safeParse(role).success) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(permission);
  } catch {
    return null;
  }
  const ability = buildDelegatedConsoleAbility(parsed);
  return ability.rules.length ? ability : null;
}

/** 서버에서 확인한 사용자 정의 역할의 permission만 받는다. 기존 계정 규칙을 합산하지 않는다. */
export function buildDelegatedConsoleAbility(permission: unknown): AppAbility {
  const result = delegatedPermissions.safeParse(permission);
  if (!result.success) return createMongoAbility<AppAbility>([]);
  return createMongoAbility<AppAbility>(
    delegatedSubjects.flatMap((subject) => {
      const action = result.data[subject];
      return action ? [{ action, subject }] : [];
    }),
  );
}
