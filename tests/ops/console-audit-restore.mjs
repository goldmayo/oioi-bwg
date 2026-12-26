import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";

import postgres from "postgres";

// --local --audit-restore 전용. 실행기가 방금 만든 합성 DB만 읽고 파일을 남기지 않는다.
const runtime = new URL(process.env.DATABASE_URL);
const verification = new URL(process.env.M7_TEST_POSTGRES_VERIFICATION_URL);
for (const url of [runtime, verification]) {
  assert.equal(url.protocol, "postgresql:");
  assert.equal(url.host, "127.0.0.1:5432");
  assert.equal(url.search, "");
  assert.match(url.pathname, /^\/oioi_m7_test_\d{13}_[a-f0-9]{12}$/);
}
assert.equal(runtime.pathname, verification.pathname);
assert.equal(verification.username, "oioibawige");
assert.equal(runtime.username, process.env.M9_TEST_RUNTIME_APP_ROLE);
assert.match(runtime.username, /^m9_app_[0-9a-f_]+$/);
const source = runtime.pathname.slice(1);
const destination = "oioi_m7_test_restore_" + randomUUID().replaceAll("-", "");
const ledgers = [
  "console_auth_transfer",
  "console_admin_registration",
  "console_admin_event",
  "console_audit_event",
];

function runTool(tool, db, args, input) {
  const result = spawnSync(
    "docker",
    [
      "compose",
      "-f",
      "compose.dev.yml",
      "exec",
      "-T",
      "postgres",
      tool,
      "-U",
      verification.username,
      "-d",
      db,
      ...args,
    ],
    { input, timeout: 30000, maxBuffer: 16 * 1024 * 1024 },
  );
  assert.equal(result.status, 0, tool + " failed on isolated audit fixture");
  return result.stdout;
}

const org = "019a0170-0000-7000-8000-000000000001";
const actor = "019a0170-0000-7000-8000-000000000002";
const invitation = "019a0170-0000-7000-8000-000000000003";
const inviteEvent = "019a0170-0000-7000-8000-000000000004";
const request = "019a0170-0000-7000-8000-000000000005";
const proof = "019a0170-0000-7000-8000-000000000006";
const recorded = "019a0170-0000-7000-8000-000000000007";
const replay = "019a0170-0000-7000-8000-000000000008";

async function prepare(sql) {
  await sql`insert into console_admin_registration (account_id,organization_id) values (${actor},${org})`;
  await sql`insert into console_admin_event (id,organization_id,actor_id,action,target_id)
    values (${inviteEvent},${org},${actor},'invite',${invitation})`;
  await sql`insert into console_audit_event (id,organization_id,channel,actor_id,action,outcome,details)
    values (${request},${org},'console',${actor},'mail.requested','requested',${sql.json({ adminEventId: inviteEvent })})`;
  await sql`insert into console_auth_verification(id,identifier,value,expires_at,created_at,updated_at)
    values (${proof},'synthetic-only','not-a-token',now()+interval '1 hour',now(),now())`;
}

function recordReceipt(sql, id) {
  return sql`insert into console_audit_event (id,organization_id,channel,actor_id,action,outcome,details)
    values (${id},${org},'console',${actor},'mail.submission','submitted',${sql.json({ requestId: request })})`;
}

async function checkRestore(sql) {
  for (const table of ledgers) {
    const [acl] = await sql`select has_table_privilege(current_user,${table},'select') and
      has_table_privilege(current_user,${table},'insert') and not
      has_table_privilege(current_user,${table},'update,delete,truncate') as intact`;
    assert.equal(acl.intact, true, table);
  }
  const links = await sql`select a.target_id from console_admin_event a join console_audit_event e
    on a.id::text=e.details->>'adminEventId' and a.organization_id=e.organization_id
    where e.id=${request} and a.actor_id=e.actor_id`;
  assert.equal(links[0]?.target_id, invitation);
  assert.equal(
    (await sql`select id from console_audit_event where details->>'requestId'=${request}`).length,
    0,
  );
  // 백업 이후 폐기한 모의 증명이 되살아난다. 실제 인증이나 외부 발송은 하지 않는다.
  assert.equal(
    (await sql`delete from console_auth_verification where id=${proof} returning id`).length,
    1,
  );
  // 원본에서 대조한 접수 결과만 복원한다. 다른 행 ID로 같은 결과를 중복 기록할 수 없다.
  await recordReceipt(sql, recorded);
  await assert.rejects(recordReceipt(sql, replay), {
    code: "23505",
    constraint_name: "console_audit_event_request_link",
  });
  assert.equal(
    (await sql`select id from console_audit_event where details->>'requestId'=${request}`).length,
    1,
  );
}

const admin = postgres(verification.href, { max: 1 });
const app = postgres(runtime.href, { max: 1 });
let created = false;
let restored;
try {
  await prepare(app);
  const backup = runTool("pg_dump", source, [
    "-Fc",
    ...[...ledgers, "console_auth_verification"].flatMap((name) => ["-t", "public." + name]),
  ]);
  assert.ok(backup.length);
  await recordReceipt(app, recorded);
  assert.equal(
    (await app`delete from console_auth_verification where id=${proof} returning id`).length,
    1,
  );
  await admin`create database ${admin(destination)}`;
  created = true;
  runTool("pg_restore", destination, ["--exit-on-error", "--single-transaction"], backup);
  const url = new URL(runtime);
  url.pathname = "/" + destination;
  restored = postgres(url.href, { max: 1 });
  await checkRestore(restored);
  console.log(
    "Audit restore passed: ledger links, application ACL, stale proof, missing receipt and duplicate prevention",
  );
} finally {
  await restored?.end();
  await app.end();
  try {
    if (created) await admin`drop database ${admin(destination)}`;
  } finally {
    await admin.end();
  }
}
