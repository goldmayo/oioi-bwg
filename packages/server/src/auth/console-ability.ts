import "server-only";

import { AbilityBuilder, createMongoAbility } from "@casl/ability";
import { delegatedPermissions } from "@oioi-bwg/contracts/console-admin";
import type { AppAbility } from "./ability";

export { delegatedCarouselActions } from "@oioi-bwg/contracts/console-admin";

/** 서버에서 확인한 사용자 정의 역할의 permission만 받는다. 기존 계정 규칙을 합산하지 않는다. */
export function buildDelegatedConsoleAbility(permission: unknown): AppAbility {
  const { can, build } = new AbilityBuilder<AppAbility>(createMongoAbility);
  const result = delegatedPermissions.safeParse(permission);
  if (result.success) can([...new Set(result.data.HomeCarousel)], "HomeCarousel");
  return build();
}
