import { ACTION, SUBJECT, type PERMISSION_MATRIX } from "@oioi-bwg/contracts/authorization";
import type { Ability } from "./ability";
import { canManage } from "./management";

function canView(ability: Ability) {
  return ability.can(ACTION.READ, SUBJECT.HOME_CAROUSEL);
}

function canSaveDraft(ability: Ability) {
  return canView(ability) && ability.can(ACTION.UPDATE, SUBJECT.HOME_CAROUSEL);
}

function canUploadImage(ability: Ability) {
  return canView(ability) && ability.can(ACTION.UPLOAD, SUBJECT.HOME_CAROUSEL);
}

function canChangePublication(
  ability: Ability,
  action: (typeof PERMISSION_MATRIX.HomeCarousel.superOnly)[number],
) {
  return canManage(ability) && ability.can(action, SUBJECT.HOME_CAROUSEL);
}

export const homeCarouselPolicy = {
  canView,
  canSaveDraft,
  canUploadImage,
  canReplaceDraftImage(ability: Ability) {
    return canSaveDraft(ability) && canUploadImage(ability);
  },
  canPublish(ability: Ability) {
    return canChangePublication(ability, ACTION.PUBLISH);
  },
  canUnpublish(ability: Ability) {
    return canChangePublication(ability, ACTION.UNPUBLISH);
  },
};
