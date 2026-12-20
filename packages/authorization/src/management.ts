import { ACTION, SUBJECT } from "@oioi-bwg/contracts/authorization";
import type { Ability } from "./ability";
export function canManage(ability: Ability) {
  return ability.can(ACTION.MANAGE, SUBJECT.ALL);
}
