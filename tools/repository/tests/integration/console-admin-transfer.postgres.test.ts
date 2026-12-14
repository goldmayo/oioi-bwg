import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { generateSync } from "otplib";
import { afterAll, expect, test } from "vitest";

import { encryptAdminMfaSecret } from "@oioi-bwg/server/auth/admin-mfa-crypto";
import { generateAdminMfaSecret } from "@oioi-bwg/server/auth/admin-mfa-totp";
import { getDatabase } from "@oioi-bwg/server/db";
import { createEntityId } from "@oioi-bwg/server/db/entity-id";
import {
  account,
  adminMfa,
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

test("실제 CLI는 전체 사전 점검·승인 확인·운영자 MFA 후에만 쓰고 재실행 시 건너뛴다", async () => {
  const id = createEntityId(),
    organizationId = createEntityId(),
    roleId = createEntityId();
  const email = id + "@example.invalid",
    password = randomBytes(10).toString("hex") + "Aa!";
  const source = randomBytes(32),
    secret = generateAdminMfaSecret();
  const keys = {
    sourceKey: source.toString("base64"),
    targetKey: randomBytes(32).toString("base64"),
  };
  await db.insert(account).values({ id, role: "ADMIN", status: "ACTIVE" });
  await bootstrapConsoleAdminCredential(id, null, email, password);
  await db.insert(adminMfa).values({
    accountId: id,
    encryptedSecret: encryptAdminMfaSecret(id, secret, source),
    enabledAt: new Date().toISOString(),
    lastUsedStep: 1,
  });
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
  const row = { accountId: id, organizationId, roleId, role: "reader", mfaVersion: 1 };
  const plan = {
    requestId: createEntityId(),
    operatorId: id,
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
  const first = await check();
  expect(first.exit, first.output).toBe(0);
  const result = JSON.parse(first.output);
  expect(result).toMatchObject({ success: true, ready: 1, skipped: 0 });
  const apply = [
    ...args,
    "--apply",
    "--reason-file",
    file("reason", "approved-transfer"),
    "--confirm",
    result.confirm,
  ];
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

  const code = generateSync({ secret });
  const execute = (value: string) =>
    runInTerminal(apply, [
      ["Console email (hidden): ", email],
      ["Console password (hidden): ", password],
      ["Console TOTP (hidden): ", value],
    ]);
  const failure = await execute("invalid");
  expect(failure.output).toContain("OPERATOR_REJECTED");
  expect(await db.$count(consoleAuthTransfer, eq(consoleAuthTransfer.accountId, id))).toBe(0);
  const success = await execute(code);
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
