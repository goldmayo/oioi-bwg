import { entityIdSchema } from "@oioi-bwg/contracts/entity-id";
import { waveformDataSchema, waveformJobSchema } from "@oioi-bwg/contracts/waveform";
import type { RequestContext } from "@oioi-bwg/server/auth/request-context";
import { recordSensitiveDenial } from "@oioi-bwg/server/services/console-access-audit";
import { getSongWaveform, importSongWaveform } from "@oioi-bwg/server/services/waveform-service";
import { z } from "zod";

import { jsonResponse, toErrorResponse } from "@/server/http/api-response";
import { readBoundedJsonBody } from "@/server/http/bounded-json-body";
import { wakeNotificationDispatcher } from "@/server/notifications/dispatcher";
import { authorizeOperatorRequest, operatorNoStore } from "@/server/operator/boundary";

import { readRequestObservation } from "@/shared/lib/observability-correlation";

const route = "/api/operator/songs/[id]/waveform";
export async function GET(request: Request, params: { params: Promise<{ id: string }> }) {
  try {
    const { context } = await authorizeOperatorRequest(request);
    const id = entityIdSchema.parse((await params.params).id);
    return operatorNoStore(
      jsonResponse(waveformDataSchema.nullable(), await getSongWaveform(context, id)),
    );
  } catch (error) {
    return operatorNoStore(
      toErrorResponse(error, { route, ...readRequestObservation(request.headers, route) }),
      error,
    );
  }
}
export async function PUT(request: Request, params: { params: Promise<{ id: string }> }) {
  let context: RequestContext | undefined;
  try {
    context = (await authorizeOperatorRequest(request)).context;
    const id = entityIdSchema.parse((await params.params).id);
    const writeMode = z
      .enum(["if-absent", "replace"])
      .parse(request.headers.get("x-oioi-waveform-write-mode") ?? "if-absent");
    const input = waveformDataSchema.parse(await readBoundedJsonBody(request));
    const job = await importSongWaveform(context, id, input, {
      replaceExisting: writeMode === "replace",
    });
    wakeNotificationDispatcher();
    return operatorNoStore(jsonResponse(waveformJobSchema, job));
  } catch (error) {
    await recordSensitiveDenial(error, context, "waveform");
    return operatorNoStore(
      toErrorResponse(error, { route, ...readRequestObservation(request.headers, route) }),
      error,
    );
  }
}
