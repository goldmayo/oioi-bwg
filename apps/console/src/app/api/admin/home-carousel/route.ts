import { adminHomeCarouselSchema } from "@oioi-bwg/contracts/home-carousel";
import { getAdminHomeCarousel } from "@oioi-bwg/server/services/home-carousel-service";

import type { RequestAuthorization } from "@/server/auth/request-context";
import { jsonResponse, toErrorResponse } from "@/server/http/api-response";

import { getCarouselAuthorization } from "./_lib/request";

export async function GET() {
  let authorization: RequestAuthorization | undefined;
  try {
    authorization = await getCarouselAuthorization();
    return jsonResponse(adminHomeCarouselSchema, await getAdminHomeCarousel(authorization.context));
  } catch (error) {
    return toErrorResponse(error, { route: "/api/admin/home-carousel", authorization });
  }
}
