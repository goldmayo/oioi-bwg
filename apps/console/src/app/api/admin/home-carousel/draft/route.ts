import { homeCarouselPolicy } from "@oioi-bwg/authorization";
import {
  adminHomeCarouselSchema,
  saveHomeCarouselDraftSchema,
} from "@oioi-bwg/contracts/home-carousel";
import { recordSensitiveDenial } from "@oioi-bwg/server/services/console-access-audit";
import { saveAdminHomeCarouselDraft } from "@oioi-bwg/server/services/home-carousel-service";

import type { RequestAuthorization } from "@/server/auth/request-context";
import { jsonResponse, toErrorResponse } from "@/server/http/api-response";
import { readBoundedJsonBody } from "@/server/http/bounded-json-body";

import { authorizeCarouselMutation } from "../_lib/request";

export async function PUT(request: Request) {
  let authorization: RequestAuthorization | undefined;
  try {
    authorization = await authorizeCarouselMutation(request, homeCarouselPolicy.canSaveDraft);
    const input = saveHomeCarouselDraftSchema.parse(await readBoundedJsonBody(request, 256 * 1024));
    return jsonResponse(
      adminHomeCarouselSchema,
      await saveAdminHomeCarouselDraft(authorization.context, input),
    );
  } catch (error) {
    await recordSensitiveDenial(error, authorization?.context, "content");
    return toErrorResponse(error, { route: "/api/admin/home-carousel/draft", authorization });
  }
}
