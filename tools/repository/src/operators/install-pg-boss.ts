import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

import {
  consoleJobInstallationSql,
  consoleJobSchemaVersion,
  createConsoleJobClient,
  pushQueue,
  pushQueueOptions,
  verifyConsoleJobQueue,
} from "@oioi-bwg/server/jobs/console";
import postgres, { type TransactionSql } from "postgres";

// Review the generated SQL and runtime ACL together before changing the pinned release.
const reviewedPlan = "769ce88126b3ba8dcfe930c818cdcb220a945c6683ce4029c726805f4886d4a8";

async function grantRuntime(sql: TransactionSql, appRole: string) {
  const app = sql(appRole);
  await sql`revoke execute on all functions in schema pgboss from public, ${app}`;
  await sql`grant execute on function pgboss.job_now() to ${app}`;
  await sql`revoke all on pgboss.version, pgboss.queue, pgboss.bam, pgboss.job,
    pgboss.job_common, pgboss.job_dependency, pgboss.instance from public, ${app}`;
  await sql`grant select, update (flow_on, monitor_backoff_on) on pgboss.version to ${app}`;
  await sql`grant select, update (
    monitor_claim_on, monitor_on, maintain_on, deferred_count, blocked_count,
    queued_count, ready_count, active_count, failed_count, retained_count,
    retained_on, total_count, singletons_active, ready_history
  ) on pgboss.queue to ${app}`;
  await sql`grant select, insert, update, delete on pgboss.job_common to ${app}`;
  // Failure handling references the parent even without a dead-letter queue.
  await sql`grant insert on pgboss.job to ${app}`;
  await sql`grant select, delete on pgboss.job_dependency to ${app}`;
  // trimDeadInstances locks stale rows FOR UPDATE even when instance registration is off.
  await sql`grant select (id, started_on, stopped_on, heartbeat_on, heartbeat_seconds),
    update (stopped_on), delete on pgboss.instance to ${app}`;
  await sql`grant usage on schema pgboss to ${app}`;
}

async function installConsoleJobs(databaseUrl: string, appRole: string) {
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(appRole)) throw new Error("Invalid application role");
  const plan = consoleJobInstallationSql();
  if (createHash("sha256").update(plan).digest("hex") !== reviewedPlan) {
    throw new Error("Review the new pg-boss installation SQL before applying it");
  }
  const db = postgres(databaseUrl, { max: 1, connection: { statement_timeout: 30000 } });
  const boss = createConsoleJobClient(databaseUrl, { supervise: false });
  try {
    const [schema] = await db<{ installed: boolean; empty: boolean }[]>`
      select to_regclass('pgboss.version') is not null as installed,
        not exists (select from pg_class where relnamespace = n.oid)
        and not exists (select from pg_proc where pronamespace = n.oid)
        and not exists (select from pg_type where typnamespace = n.oid) as empty
      from pg_namespace n
      where n.nspname = 'pgboss' and pg_get_userbyid(n.nspowner) = current_user
        and not has_database_privilege(current_user, current_database(), 'create')
        and has_table_privilege(${appRole}::name, 'public.notification_delivery', 'insert')
        and not has_database_privilege(${appRole}::name, current_database(), 'create')
        and not has_schema_privilege(${appRole}::name, n.oid, 'create')
    `;
    if (!schema) throw new Error("Expected the bootstrapped pg-boss schema and restricted roles");
    if (!schema.installed) {
      if (!schema.empty) throw new Error("Refusing to install into a nonempty schema");
      // The reviewed upstream plan owns BEGIN, its advisory lock and COMMIT.
      await db.unsafe(plan).simple();
    }
    const versions = await db<{ version: number }[]>`select version from pgboss.version`;
    if (versions.length !== 1 || versions[0]?.version !== consoleJobSchemaVersion) {
      throw new Error("Explicit pg-boss migration review required");
    }
    await boss.start();
    await boss.createQueue(pushQueue, pushQueueOptions);
    await verifyConsoleJobQueue(boss);
    await db.begin((sql) => grantRuntime(sql, appRole));
  } finally {
    await Promise.all([boss.stop(), db.end()]);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // Direct execution must not inherit an arbitrary application's connection string.
  const databaseUrl = process.env.CONSOLE_JOB_MIGRATOR_URL;
  if (!databaseUrl) throw new Error("Run the guarded db:install-jobs command");
  installConsoleJobs(databaseUrl, process.env.CONSOLE_JOB_APP_ROLE ?? "oioi_app")
    .then(() => console.log(`Console pg-boss schema ${consoleJobSchemaVersion} ready`))
    .catch(() => {
      console.error("Console pg-boss setup failed. Check schema ownership, version and grants.");
      process.exitCode = 1;
    });
}
