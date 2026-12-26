import {
  adminAlbumListSchema,
  albumSummarySchema,
  saveAdminAlbumSchema,
} from "@oioi-bwg/contracts/album";
import { createAlbum, listAdminAlbums } from "@oioi-bwg/server/services/album-service";
import { recordSensitiveDenial } from "@oioi-bwg/server/services/console-access-audit";

import { getRequestAuthorization, type RequestAuthorization } from "@/server/auth/request-context";
import { jsonResponse, parseJsonRequest, toErrorResponse } from "@/server/http/api-response";

import { readRequestObservation } from "@/shared/lib/observability-correlation";

export async function GET(request: Request) {
  let authorization: RequestAuthorization | undefined;
  try {
    const albums = await listAdminAlbums((authorization = await getRequestAuthorization()).context);
    return jsonResponse(adminAlbumListSchema, albums);
  } catch (error) {
    return toErrorResponse(error, {
      route: "/api/admin/albums",
      ...readRequestObservation(request.headers, "/api/admin/albums"),
      authorization,
    });
  }
}

export async function POST(request: Request) {
  let authorization: RequestAuthorization | undefined;
  try {
    const input = await parseJsonRequest(request, saveAdminAlbumSchema);
    const album = await createAlbum(
      (authorization = await getRequestAuthorization()).context,
      input,
    );
    return jsonResponse(albumSummarySchema, album, { status: 201 });
  } catch (error) {
    await recordSensitiveDenial(error, authorization?.context, "content");
    return toErrorResponse(error, {
      route: "/api/admin/albums",
      ...readRequestObservation(request.headers, "/api/admin/albums"),
      authorization,
    });
  }
}
