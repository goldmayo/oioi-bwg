import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, eq, inArray, sql } from "drizzle-orm";
import { generateSync } from "otplib";
import { afterAll, expect, test, vi } from "vitest";

import { encryptAdminMfaSecret } from "@oioi-bwg/server/auth/admin-mfa-crypto";
import { generateAdminMfaSecret } from "@oioi-bwg/server/auth/admin-mfa-totp";
import { getDatabase } from "@oioi-bwg/server/db";
import { createEntityId } from "@oioi-bwg/server/db/entity-id";
import {
  account,
  adminMfa,
  consoleAdminEvent,
  consoleAdminRegistration,
  passwordCredential,
  consoleAuthTransfer,
  consoleAuthSchema as auth,
} from "@oioi-bwg/server/db/schema";
import { bootstrapConsoleAdminCredential } from "@oioi-bwg/server/services/console-admin-bootstrap-service";
import { runInTerminal } from "./operator-terminal";

const url = new URL(process.env.DATABASE_URL ?? "http://invalid");
if (url.hostname !== "127.0.0.1" || url.search || !/^\/oioi_m7_test_[a-z0-9_]+$/.test(url.pathname))
  throw new Error("Refusing non-isolated database");
const db = getDatabase();
const dir = mkdtempSync(path.join(tmpdir(), "p12-transfer-"));
afterAll(async () => {
  await db.$client.end();
  rmSync(dir, { recursive: true, force: true });
});
function file(name: string, data: unknown) {
  const target = path.join(dir, name);
  writeFileSync(target, JSON.stringify(data), { mode: 0o600 });
  return target;
}

async function sourceAdmin(source: Buffer) {
  const id = createEntityId();
  const email = id + "@example.invalid",
    password = randomBytes(10).toString("hex") + "Aa!";
  const secret = generateAdminMfaSecret();
  await db.insert(account).values({ id, role: "ADMIN", status: "ACTIVE" });
  await bootstrapConsoleAdminCredential(id, null, email, password);
  await db.insert(adminMfa).values({
    accountId: id,
    encryptedSecret: encryptAdminMfaSecret(id, secret, source),
    enabledAt: new Date().toISOString(),
    lastUsedStep: 1,
  });
  return { id, email, password, secret };
}

async function fixture() {
  const source = randomBytes(32);
  const keys = {
    sourceKey: source.toString("base64"),
    targetKey: randomBytes(32).toString("base64"),
  };
  const actor = await sourceAdmin(source);
  const organizationId = createEntityId(),
    roleId = createEntityId();
  await db
    .insert(auth.organization)
    .values({ id: organizationId, slug: organizationId, name: "test" });
  await db.insert(auth.organizationRole).values({
    id: roleId,
    organizationId,
    role: "reader",
    permission: '{"HomeCarousel":["read"]}',
  });
  const [instance] =
    await db.$client`select extract(epoch from pg_postmaster_start_time())::text as started`;
  const config = file("config", {
    scope: "local-compose",
    operatorUid: process.getuid!(),
    databaseUrl: url.toString(),
    serverStartedAt: instance!.started,
  });
  const row = { accountId: actor.id, organizationId, roleId, role: "reader", mfaVersion: 1 };
  const plan = {
    requestId: createEntityId(),
    operatorId: actor.id,
    operatorVersion: 1,
    assignments: [row],
  };
  const args = [
    process.execPath,
    "--conditions=react-server",
    "--import",
    "tsx",
    "scripts/console-admin-transfer.ts",
    "--config",
    config,
    "--plan",
    file("plan", plan),
    "--keys",
    file("keys", keys),
  ];
  const check = () => runInTerminal(args, []);
  const approval = (confirm: string) => [
    ...args,
    "--apply",
    "--reason-file",
    file("reason", "approved-transfer"),
    "--confirm",
    confirm,
  ];
  return { actor, source, keys, row, plan, check, approval };
}

function execute(
  apply: string[],
  actor: Awaited<ReturnType<typeof sourceAdmin>>,
  code = generateSync({ secret: actor.secret }),
) {
  return runInTerminal(apply, [
    ["Console email (hidden): ", actor.email],
    ["Console password (hidden): ", actor.password],
    ["Console TOTP (hidden): ", code],
  ]);
}

test("실제 CLI는 전체 사전 점검·승인 확인·운영자 MFA 후에만 쓰고 재실행 시 건너뛴다", async () => {
  const { actor, keys, row, plan, check, approval } = await fixture();
  const { id, email, password, secret } = actor;
  const first = await check();
  expect(first.exit, first.output).toBe(0);
  const result = JSON.parse(first.output);
  expect(result).toMatchObject({ success: true, ready: 1, skipped: 0 });
  const apply = approval(result.confirm);
  file("plan", { ...plan, assignments: [row, { ...row, accountId: createEntityId() }] });
  expect((await check()).output).toContain("INELIGIBLE_ACCOUNT");
  expect((await runInTerminal(apply, [])).output).toContain("CONFIRMATION_MISMATCH");
  file("plan", { ...plan, assignments: [row, row] });
  expect((await check()).output).toContain("DUPLICATE_ACCOUNT");
  file("plan", plan);
  expect(await db.$count(auth.user, eq(auth.user.id, id))).toBe(0);
  expect(
    (await db.query.adminMfa.findFirst({ where: eq(adminMfa.accountId, id) }))?.lastUsedStep,
  ).toBe(1);

  const failure = await execute(apply, actor, "invalid");
  expect(failure.output).toContain("OPERATOR_REJECTED");
  expect(await db.$count(consoleAuthTransfer, eq(consoleAuthTransfer.accountId, id))).toBe(0);
  const code = generateSync({ secret });
  const success = await execute(apply, actor, code);
  expect(success.exit, success.output).toBe(0);
  expect(success.output).toContain('"transferred":1');
  expect(await db.$count(consoleAuthTransfer, eq(consoleAuthTransfer.accountId, id))).toBe(1);
  const retry = await runInTerminal(apply, []);
  expect(JSON.parse(retry.output)).toMatchObject({ skipped: 1, transferred: 0 });
  for (const sensitive of [
    keys.sourceKey,
    keys.targetKey,
    secret,
    password,
    email,
    id,
    code,
    url.password,
    "approved-transfer",
  ])
    expect(success.output + failure.output + retry.output).not.toContain(sensitive);
  file("keys", { ...keys, targetKey: randomBytes(32).toString("base64") });
  expect((await check()).output).toContain("INVALID_CREDENTIAL");
}, 60000);

test("최초 슈퍼 지정은 단독 배정만 승인하고 원장과 일치하는 요청만 건너뛴다", async () => {
  const { actor, row, plan, check, approval } = await fixture();
  const owner = { ...row, roleId: null, role: "super_admin" };
  file("plan", { ...plan, assignments: [owner, { ...row, accountId: createEntityId() }] });
  expect((await check()).exit).not.toBe(0);
  file("plan", { ...plan, assignments: [owner] });
  const preview = JSON.parse((await check()).output);
  expect(preview).toMatchObject({ success: true, ready: 1 });
  const apply = approval(preview.confirm);
  const result = await execute(apply, actor);
  expect(result.exit, result.output).toBe(0);
  expect(result.output).toContain('"transferred":1');
  const retry = await runInTerminal(apply, []);
  expect(JSON.parse(retry.output)).toMatchObject({ success: true, skipped: 1, transferred: 0 });

  // 같은 대상이어도 요청 ID에 대응하는 최초 지정 증거가 없으면 재지정·건너뛰기 모두 금지한다.
  file("plan", { ...plan, requestId: createEntityId(), assignments: [owner] });
  const conflict = JSON.parse((await check()).output);
  expect(conflict).toMatchObject({
    success: false,
    skipped: 0,
    ready: 0,
    transferred: 0,
    issues: { TRANSFER_CONFLICT: 1 },
  });
  expect(conflict).not.toHaveProperty("confirm");
  const events = await db
    .select()
    .from(consoleAdminEvent)
    .where(eq(consoleAdminEvent.organizationId, row.organizationId));
  expect(events).toMatchObject([
    {
      id: plan.requestId,
      action: "bootstrap",
      actorId: actor.id,
      targetId: actor.id,
      role: owner.role,
    },
  ]);
  const registrations = await db
    .select()
    .from(consoleAdminRegistration)
    .where(eq(consoleAdminRegistration.organizationId, row.organizationId));
  expect(registrations).toMatchObject([{ accountId: actor.id, invitationId: null }]);
}, 60000);

test("실행 중 두 번째 역할이 무효화되면 첫 계정만 보존하고 재승인 후 누락 없이 이어간다", async () => {
  const { actor, source, row, plan, check, approval } = await fixture();
  const second = await sourceAdmin(source);
  const third = await sourceAdmin(source);
  const ids = [actor.id, second.id, third.id];
  const roleId = createEntityId();
  const permission = '{"WaveformSource":["read","register"]}';
  await db.insert(auth.organizationRole).values({
    id: roleId,
    organizationId: row.organizationId,
    role: "waveform",
    permission,
  });
  const assignments = [
    row,
    { ...row, accountId: second.id, roleId, role: "waveform" },
    { ...row, accountId: third.id },
  ];
  file("plan", { ...plan, assignments });
  const first = JSON.parse((await check()).output);
  expect(first).toMatchObject({ success: true, ready: 3, skipped: 0 });
  const apply = approval(first.confirm);
  const completed = () =>
    db.$count(consoleAuthTransfer, inArray(consoleAuthTransfer.accountId, ids));
  const affected = eq(auth.organizationRole.id, roleId);
  // 읽기 전용 점검은 기존 권한을 본다. 두 번째 배정의 공유 잠금만 기다리게 한 뒤 변경을 커밋한다.
  let processResult: ReturnType<typeof execute> | undefined;
  await db.transaction(async (tx) => {
    await tx
      .update(auth.organizationRole)
      .set({ permission: '{"HomeCarousel":["publish"]}' })
      .where(affected);
    processResult = execute(apply, actor);
    await vi.waitFor(async () => expect(await completed()).toBe(1), {
      timeout: 12000,
      interval: 100,
    });
  });
  const stopped = await processResult;
  expect(stopped?.exit).toBe(1);
  expect(stopped?.output).toContain('"transferred":1');
  expect(stopped?.output).toContain("INVALID_ROLE");
  expect(await db.$count(auth.user, inArray(auth.user.id, [second.id, third.id]))).toBe(0);
  const rejected = JSON.parse((await check()).output);
  expect(rejected).toMatchObject({
    success: false,
    skipped: 1,
    ready: 1,
    issues: { INVALID_ROLE: 1 },
  });
  expect(rejected).not.toHaveProperty("confirm");

  await db.update(auth.organizationRole).set({ permission }).where(affected);
  const requestId = createEntityId();
  file("plan", { ...plan, assignments, requestId, operatorId: second.id });
  const next = JSON.parse((await check()).output);
  expect(next).toMatchObject({ success: true, ready: 2, skipped: 1 });
  const resumed = await execute(approval(next.confirm), second);
  expect(resumed.exit).toBe(0);
  expect(resumed.output).toContain('"transferred":2');
  const final = JSON.parse((await check()).output);
  expect(final).toMatchObject({ success: true, total: 3, ready: 0, skipped: 3 });
  const saved = await db
    .select()
    .from(consoleAuthTransfer)
    .where(inArray(consoleAuthTransfer.accountId, ids));
  expect(saved).toHaveLength(ids.length);
  for (const assignment of assignments) {
    const id = assignment.accountId;
    const original = id === actor.id;
    expect(saved.find((item) => item.accountId === id)).toMatchObject({
      ...assignment,
      operatorId: original ? actor.id : second.id,
      requestId: original ? plan.requestId : requestId,
    });
  }
  // 0건 누락과 원본 해시 보존은 평문과 해시를 테스트 출력에 싣지 않고 DB에서 대조한다.
  const matched = await db
    .select({ id: passwordCredential.accountId })
    .from(passwordCredential)
    .innerJoin(
      auth.account,
      and(
        eq(auth.account.userId, passwordCredential.accountId),
        eq(auth.account.accountId, sql`${passwordCredential.accountId}::text`),
        eq(auth.account.providerId, "credential"),
        eq(auth.account.password, passwordCredential.passwordHash),
      ),
    )
    .where(inArray(passwordCredential.accountId, ids));
  expect(new Set(matched.map(({ id }) => id))).toEqual(new Set(ids));
}, 60000);
