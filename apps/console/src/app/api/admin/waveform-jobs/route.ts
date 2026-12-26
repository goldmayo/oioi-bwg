import { consolePolicy } from "@oioi-bwg/authorization";
import { waveformAcceptedSchema, waveformRequestSchema } from "@oioi-bwg/contracts/waveform";
import { AppError } from "@oioi-bwg/server/errors/app-error";
import { recordSensitiveDenial } from "@oioi-bwg/server/services/console-access-audit";
import { requestWaveformJob } from "@oioi-bwg/server/services/waveform-service";

import {
  getRequestAuthorization,
  type RequestAuthorization,
  requireUser,
} from "@/server/auth/request-context";
import { jsonResponse, parseJsonRequest, toErrorResponse } from "@/server/http/api-response";
import { assertConsoleOrigin } from "@/server/http/console-origin";
import { acceptWaveformResult } from "@/server/notifications/waveform-result";
import { enqueueWaveform } from "@/server/waveform/enqueue";

import { getWaveformGenerationConfig } from "@/shared/config/console-runtime";
import { readRequestObservation } from "@/shared/lib/observability-correlation";

export async function POST(request: Request) {
  let authorization: RequestAuthorization | undefined;
  try {
    const config = getWaveformGenerationConfig();
    if (!config.enabled) throw new AppError("FORBIDDEN");
    const verified = await getRequestAuthorization();
    requireUser(verified.context);
    // 출처 오류를 로그인한 사용자의 업무 거절로 귀속하지 않는다.
    assertConsoleOrigin(request.headers);
    authorization = verified;
    if (!consolePolicy.canManage(authorization.context.ability)) throw new AppError("FORBIDDEN");
    const { songId } = await parseJsonRequest(request, waveformRequestSchema);
    const { job, created } = await requestWaveformJob(
      authorization.context,
      songId,
      config.allowedVideoIds,
    );
    if (created) {
      const outcome = await enqueueWaveform({
        jobId: job.id,
        songId: job.songId,
        videoId: job.videoId,
      });
      if (outcome === "NOT_ENQUEUED") {
        const ack = await acceptWaveformResult({
          jobId: job.id,
          attemptId: null,
          status: "FAILED",
          errorCode: "ENQUEUE_FAILED",
        });
        if (ack.applied) throw new AppError("ENQUEUE_FAILED");
      }
    }
    return jsonResponse(
      waveformAcceptedSchema,
      { jobId: job.id },
      {
        status: 202,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (error) {
    await recordSensitiveDenial(error, authorization?.context, "waveform");
    const response = toErrorResponse(error, {
      route: "/api/admin/waveform-jobs",
      ...readRequestObservation(request.headers, "/api/admin/waveform-jobs"),
      authorization,
    });
    response.headers.set("Cache-Control", "no-store");
    return response;
  }
}
