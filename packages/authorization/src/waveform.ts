import { ACTION, SUBJECT } from "@oioi-bwg/contracts/authorization";
import type { Ability } from "./ability";
function canRead(ability: Ability) {
  return ability.can(ACTION.READ, SUBJECT.WAVEFORM_SOURCE);
}
function canRegister(ability: Ability) {
  return ability.can(ACTION.REGISTER, SUBJECT.WAVEFORM_SOURCE);
}
export const waveformPolicy = {
  canRead,
  canRegister,
  canApproveOperator(ability: Ability) {
    return canRead(ability) && canRegister(ability);
  },
};
