import "server-only";

import { AbilityBuilder, createMongoAbility } from "@casl/ability";
import {
  delegatedPermissions,
  delegatedRoleName,
  delegatedWaveformActions,
} from "@oioi-bwg/contracts/console-admin";
import type { AuthenticatedRequestContext } from "./request-context";
import type { AppAbility } from "./ability";

export {
  delegatedCarouselActions,
  delegatedWaveformActions,
} from "@oioi-bwg/contracts/console-admin";

export function createOperatorContext(accountId: string): AuthenticatedRequestContext {
  const ability = buildDelegatedConsoleAbility({ WaveformSource: delegatedWaveformActions });
  return { user: { id: accountId }, ability };
}

export function buildSuperAdminAbility(): AppAbility {
  return createMongoAbility<AppAbility>([{ action: "manage", subject: "all" }]);
}

/** 이전 도구와 실제 요청에서 동일한 조직 역할을 허용한다. */
export function readDelegatedAbility(role: string, permission: string | null) {
  const name = delegatedRoleName.safeParse(role);
  if (!permission || !name.success || name.data !== role) return null;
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
  const { can, build } = new AbilityBuilder<AppAbility>(createMongoAbility);
  const result = delegatedPermissions.safeParse(permission);
  if (result.success) {
    if (result.data.HomeCarousel) can(result.data.HomeCarousel, "HomeCarousel");
    if (result.data.WaveformSource) can(result.data.WaveformSource, "WaveformSource");
  }
  return build();
}
