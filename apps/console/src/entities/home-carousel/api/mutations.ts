import { mutationOptions } from "@tanstack/react-query";

import { publishCarousel, saveCarouselDraft, unpublishCarousel, uploadCarouselImage } from "./api";

export const homeCarouselMutations = {
  save: () => mutationOptions({ mutationFn: saveCarouselDraft, meta: { skipGlobalError: true } }),
  publish: () => mutationOptions({ mutationFn: publishCarousel, meta: { skipGlobalError: true } }),
  unpublish: () =>
    mutationOptions({ mutationFn: unpublishCarousel, meta: { skipGlobalError: true } }),
  upload: () =>
    mutationOptions({ mutationFn: uploadCarouselImage, meta: { skipGlobalError: true } }),
};
