import { type APP_ACTIONS, type APP_SUBJECTS } from "@oioi-bwg/contracts/authorization";

export interface Ability {
  can(action: (typeof APP_ACTIONS)[number], subject: (typeof APP_SUBJECTS)[number]): boolean;
}
