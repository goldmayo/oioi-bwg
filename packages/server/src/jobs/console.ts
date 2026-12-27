import "server-only";

import { entityIdSchema } from "@oioi-bwg/contracts/entity-id";
import { getConstructionPlans, PgBoss, policies } from "pg-boss";
import manifest from "pg-boss/package.json" with { type: "json" };
import { z } from "zod";

export const consoleJobSchemaVersion = manifest.pgboss.schema;
export const pushQueue = "console-push";
export const pushJobSchema = z.strictObject({ deliveryId: entityIdSchema });
export const pushQueueOptions = { policy: policies.standard, partition: false, retryLimit: 0 };

export function consoleJobInstallationSql() {
  return getConstructionPlans("pgboss", { createSchema: false });
}

export function createConsoleJobClient(
  connectionString: string,
  { supervise }: { supervise: boolean },
) {
  return new PgBoss({
    connectionString,
    max: 2,
    migrate: false,
    createSchema: false,
    supervise,
    schedule: false,
    reindex: false,
    persistQueueStats: false,
    persistWarnings: false,
    registerInstance: false,
  });
}

export async function verifyConsoleJobQueue(boss: PgBoss) {
  if ((await boss.schemaVersion()) !== consoleJobSchemaVersion) {
    throw new Error("Unsupported pg-boss schema version");
  }
  const queue = await boss.getQueue(pushQueue);
  if (
    !queue ||
    queue.paused ||
    queue.partition !== pushQueueOptions.partition ||
    queue.policy !== pushQueueOptions.policy ||
    queue.retryLimit !== pushQueueOptions.retryLimit ||
    queue.deadLetter
  ) {
    throw new Error("Console push queue is missing or incompatible");
  }
}
