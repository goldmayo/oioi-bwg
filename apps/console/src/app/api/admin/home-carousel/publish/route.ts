import { homeCarouselPolicy } from "@oioi-bwg/authorization";
import {
  adminHomeCarouselSchema,
  homeCarouselVersionInputSchema,
} from "@oioi-bwg/contracts/home-carousel";
import { recordSensitiveDenial } from "@oioi-bwg/server/services/console-access-audit";
import { publishAdminHomeCarousel } from "@oioi-bwg/server/services/home-carousel-service";

import type { RequestAuthorization } from "@/server/auth/request-context";
import { jsonResponse, toErrorResponse } from "@/server/http/api-response";
import { readBoundedJsonBody } from "@/server/http/bounded-json-body";

import { authorizeCarouselMutation } from "../_lib/request";

export async function POST(request: Request) {
  let authorization: RequestAuthorization | undefined;
  try {
    authorization = await authorizeCarouselMutation(request, homeCarouselPolicy.canPublish);
    const input = homeCarouselVersionInputSchema.parse(await readBoundedJsonBody(request, 1024));
    return jsonResponse(
      adminHomeCarouselSchema,
      await publishAdminHomeCarousel(authorization.context, input),
    );
  } catch (error) {
    await recordSensitiveDenial(error, authorization?.context, "content");
    return toErrorResponse(error, { route: "/api/admin/home-carousel/publish", authorization });
  }
}
