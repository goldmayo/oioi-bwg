import { operatorRevokeResultSchema } from "@oioi-bwg/contracts/operator-auth";
import {
  authorizeOperatorToken,
  revokeOperatorToken,
} from "@oioi-bwg/server/services/operator-auth-service";
import { z } from "zod";

import { jsonResponse, toErrorResponse } from "@/server/http/api-response";
import { readBoundedJsonBody } from "@/server/http/bounded-json-body";
import {
  getOperatorToken,
  operatorNoStore,
  operatorOrganizationId,
} from "@/server/operator/boundary";

import { readRequestObservation } from "@/shared/lib/observability-correlation";
export async function POST(request: Request) {
  try {
    const token = getOperatorToken(request);
    const organizationId = operatorOrganizationId();
    await authorizeOperatorToken(token, new Date(), organizationId, "revoke");
    z.strictObject({}).parse(await readBoundedJsonBody(request, 1024));
    return operatorNoStore(
      jsonResponse(
        operatorRevokeResultSchema,
        await revokeOperatorToken(token, new Date(), organizationId),
      ),
    );
  } catch (error) {
    return operatorNoStore(
      toErrorResponse(error, {
        route: "/api/operator/auth/revoke",
        ...readRequestObservation(request.headers, "/api/operator/auth/revoke"),
      }),
      error,
    );
  }
}
