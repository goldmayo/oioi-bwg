import { homeCarouselPolicy } from "@oioi-bwg/authorization";
import { homeCarouselImageSchema } from "@oioi-bwg/contracts/home-carousel";
import { recordSensitiveDenial } from "@oioi-bwg/server/services/console-access-audit";
import { uploadHomeCarouselImage } from "@oioi-bwg/server/services/home-carousel-image-service";

import type { RequestAuthorization } from "@/server/auth/request-context";
import { jsonResponse, toErrorResponse } from "@/server/http/api-response";

import { ImageFormError, readCarouselImage } from "../_lib/image-form";
import { authorizeCarouselMutation } from "../_lib/request";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let authorization: RequestAuthorization | undefined;
  try {
    authorization = await authorizeCarouselMutation(request, homeCarouselPolicy.canUploadImage);
    const file = await readCarouselImage(request);
    return jsonResponse(
      homeCarouselImageSchema,
      await uploadHomeCarouselImage(authorization.context, file),
      { status: 201 },
    );
  } catch (error) {
    await recordSensitiveDenial(error, authorization?.context, "content");
    if (error instanceof ImageFormError)
      return Response.json(
        { code: "VALIDATION_ERROR", message: error.message },
        { status: error.status },
      );
    return toErrorResponse(error, { route: "/api/admin/home-carousel/images", authorization });
  }
}
