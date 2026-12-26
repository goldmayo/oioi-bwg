import "client-only";

import type { ConsoleQuerySource } from "@oioi-bwg/contracts/console-admin";
import { auditPageSchema, type AuditQuery } from "@oioi-bwg/contracts/console-audit";
import { queryOptions } from "@tanstack/react-query";

import { http } from "@/shared/api/http-client";
import { parseClientResponse } from "@/shared/api/http-errors";

export function auditPageOptions(
  revision: number,
  scope: AuditQuery["scope"],
  cursor: string | undefined,
  includeReads: boolean,
  takeSource: () => ConsoleQuerySource,
) {
  return queryOptions({
    queryKey: ["console-admin", "audit", revision, scope, cursor, includeReads] as const,
    queryFn: async ({ signal }) =>
      parseClientResponse(
        auditPageSchema,
        await http.get("/api/admin/audit", {
          signal,
          cache: "no-store",
          searchParams: {
            scope,
            ...(cursor ? { cursor } : {}),
            ...(includeReads ? { reads: "include" } : {}),
          },
          headers: { "X-Console-Query-Source": takeSource() },
        }),
      ),
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    gcTime: 0,
  });
}
