import { queryOptions } from "@tanstack/react-query";

import { getAdminCarousel } from "./api";
import { homeCarouselQueryKeys } from "./query-keys";

export const homeCarouselQueries = {
  admin: () =>
    queryOptions({
      queryKey: homeCarouselQueryKeys.admin(),
      queryFn: ({ signal }) => getAdminCarousel(signal),
    }),
};
