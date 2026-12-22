import type { Ability } from "./ability";
import { canManage } from "./management";
import { homeCarouselPolicy } from "./home-carousel";
export { homeCarouselPolicy };
export { waveformPolicy } from "./waveform";
export const consolePolicy = {
  canManage,
  canEnterWorkspace(ability: Ability) {
    return canManage(ability) || homeCarouselPolicy.canView(ability);
  },
};
