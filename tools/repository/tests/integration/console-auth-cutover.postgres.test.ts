import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { generateSync } from "otplib";
import { afterAll, expect, test } from "vitest";

import { encryptAdminMfaSecret } from "@oioi-bwg/server/auth/admin-mfa-crypto";
import { generateAdminMfaSecret } from "@oioi-bwg/server/auth/admin-mfa-totp";
import { getDatabase } from "@oioi-bwg/server/db";
import { createEntityId } from "@oioi-bwg/server/db/entity-id";
import {
  account,
  adminMfa,
  consoleAuditEvent,
  consoleAuthSchema as auth,
  operatorSession,
  pushInstallation,
} from "@oioi-bwg/server/db/schema";
import { bootstrapConsoleAdminCredential } from "@oioi-bwg/server/services/console-admin-bootstrap-service";
import {
  issueFirstSuper,
  beginAdminEnrollment,
  completeAdminEnrollment,
} from "@oioi-bwg/server/services/console-admin-enrollment";
import { beginConsoleLogin } from "@oioi-bwg/server/services/console-login-service";
import {
  approveOperatorGrant,
  createOperatorGrant,
} from "@oioi-bwg/server/services/operator-auth-service";
import { buildAbility } from "@oioi-bwg/server/auth/ability";
import { runInTerminal } from "./operator-terminal";

const url = new URL(process.env.DATABASE_URL ?? "http://invalid");
if (
  !["postgres:", "postgresql:"].includes(url.protocol) ||
  url.hostname !== "127.0.0.1" ||
  url.search ||
  !/^\/oioi_m7_test_[a-z0-9_]+$/.test(url.pathname)
)
  throw new Error("Refusing non-isolated database");
const db = getDatabase();
const dir = mkdtempSync(path.join(tmpdir(), "p12-cutover-"));
afterAll(async () => {
  await db.$client.end();
  rmSync(dir, { recursive: true, force: true });
});
function file(name: string, data: unknown) {
  const target = path.join(dir, name);
  writeFileSync(target, JSON.stringify(data), { mode: 0o600 });
  return target;
}

async function setup(organizationId: string) {
  const id = createEntityId(),
    email = id + "@example.invalid",
    recipient = createEntityId() + "@example.invalid";
  const password = randomBytes(12).toString("hex") + "Aa!",
    seed = generateAdminMfaSecret();
  const config = {
    organizationId,
    mfaKey: randomBytes(32),
    secret: randomBytes(32).toString("base64"),
    baseURL: "http://127.0.0.1:3001",
  };
  await db.insert(account).values({ id, role: "ADMIN", status: "ACTIVE" });
  await bootstrapConsoleAdminCredential(id, null, email, password);
  await db.insert(adminMfa).values({
    accountId: id,
    encryptedSecret: encryptAdminMfaSecret(id, seed, config.mfaKey),
    enabledAt: new Date().toISOString(),
    lastUsedStep: 1,
  });
  let token = "";
  await issueFirstSuper(
    config,
    { email, password, otp: generateSync({ secret: seed }) },
    recipient,
    async (_, link) => {
      token = link;
    },
  );
  const enrollment = await beginAdminEnrollment(config, token);
  const { accountId: userId } = await completeAdminEnrollment(config, token, {
    ...enrollment,
    password,
    otp: generateSync({ secret: enrollment.secret }),
  });
  await beginConsoleLogin(config, recipient, password);
  return { userId, legacyId: id };
}

test("전환 전 일괄 폐기는 대상을 다시 확인하고 기존 로그인·운영 도구·푸시만 원자적으로 회수한다", async () => {
  const organizationId = createEntityId();
  const [instance] =
    await db.$client`select extract(epoch from pg_postmaster_start_time())::text as started`;
  const config = file("config", {
    scope: "local-compose",
    operatorUid: process.getuid!(),
    databaseUrl: url.toString(),
    serverStartedAt: instance!.started,
  });
  const run = (mode: string, ...flags: string[]) =>
    runInTerminal(
      [
        process.execPath,
        "--conditions=react-server",
        "--import",
        "tsx",
        "scripts/console-auth-cutover.ts",
        "--config",
        config,
        "--organization-id",
        organizationId,
        "--mode",
        mode,
        ...flags,
      ],
      [],
    );
  const reason = file("reason", "approved-rehearsal");
  const apply = (confirm: string, mode = "cutover") =>
    run(mode, "--apply", "--all-console", "--reason-file", reason, "--confirm", confirm);
  expect((await run("cutover")).output).toContain("SUPER_NOT_READY");
  const { userId, legacyId } = await setup(organizationId);
  const expiresAt = new Date(Date.now() + 600000);
  const session = {
    userId,
    activeOrganizationId: organizationId,
    mfaVersion: 1,
    expiresAt,
    token: createEntityId(),
  };
  await db.insert(auth.session).values(session);
  const grant = "admin-recovery-" + userId;
  await db
    .insert(auth.verification)
    .values({ identifier: grant, value: createEntityId(), expiresAt });
  const operator = await createOperatorGrant();
  await approveOperatorGrant(
    {
      user: { id: legacyId },
      organizationId: null,
      ability: buildAbility({ accountId: legacyId, role: "ADMIN" }),
    },
    1,
    operator.userCode,
  );
  await createOperatorGrant(new Date(), organizationId);
  const operatorRevocations = () =>
    db
      .select()
      .from(consoleAuditEvent)
      .where(
        and(
          eq(consoleAuditEvent.action, "operator.revoked"),
          sql`${consoleAuditEvent.details} ->> 'approvedBy' = ${legacyId}`,
        ),
      );
  const fid = createEntityId();
  await db.insert(pushInstallation).values({
    fid,
    accountId: userId,
    mfaVersion: 1,
    expiresAt: expiresAt.toISOString(),
    bindingVersion: 2147483647,
  });
  const current = () => db.$count(auth.session, eq(auth.session.userId, userId));
  const revocations = () =>
    db
      .select({
        channel: consoleAuditEvent.channel,
        actorId: consoleAuditEvent.actorId,
        operatorUid: consoleAuditEvent.operatorUid,
        outcome: consoleAuditEvent.outcome,
        details: consoleAuditEvent.details,
      })
      .from(consoleAuditEvent)
      .where(
        and(
          eq(consoleAuditEvent.organizationId, organizationId),
          eq(consoleAuditEvent.action, "sessions.revoked"),
        ),
      )
      .orderBy(consoleAuditEvent.createdAt, consoleAuditEvent.id);
  const check = async () => JSON.parse((await run("cutover")).output);
  const initial = await check();
  expect(initial).toMatchObject({ success: true, superReady: true, applied: false });
  expect(initial.loginProofs).toBeGreaterThanOrEqual(2);
  expect(initial.operators).toBeGreaterThanOrEqual(2);
  expect(await current()).toBe(1);
  expect((await apply(initial.confirm, "abort")).output).toContain("STATE_CHANGED");
  // 마지막 갱신의 정수 범위 오류로 앞선 삭제도 모두 롤백된다.
  expect((await apply(initial.confirm)).output).toContain("OPERATION_FAILED");
  expect(await current()).toBe(1);
  expect((await check()).confirm).toBe(initial.confirm);

  await db.update(pushInstallation).set({ bindingVersion: 1 }).where(eq(pushInstallation.fid, fid));
  expect((await apply(initial.confirm)).output).toContain("STATE_CHANGED");
  const plan = await check();
  expect(await revocations()).toEqual([]);
  expect(await operatorRevocations()).toEqual([]);
  const result = await apply(plan.confirm);
  expect(result.exit).toBe(0);
  expect(await operatorRevocations()).toMatchObject([
    {
      channel: "host",
      operatorUid: process.getuid!(),
      organizationId: null,
      details: { reason: "cutover", approvedBy: legacyId, connectionId: expect.any(String) },
    },
  ]);
  const evidence = {
    channel: "host",
    actorId: null,
    operatorUid: process.getuid!(),
    outcome: "success",
    details: {
      scope: "all-console",
      mode: "cutover",
      sessions: plan.sessions,
      loginProofs: plan.loginProofs,
      operators: plan.operators,
      push: plan.push,
    },
  };
  expect(await revocations()).toEqual([evidence]);
  for (const value of [
    userId,
    session.token,
    operator.deviceCode,
    operator.userCode,
    fid,
    url.password,
  ])
    expect(result.output.includes(value)).toBe(false);
  expect(await check()).toMatchObject({
    superReady: true,
    sessions: 0,
    operators: 0,
    loginProofs: 0,
    push: 0,
  });
  expect(await db.$count(operatorSession)).toBe(0);
  expect(await db.$count(auth.verification, eq(auth.verification.identifier, grant))).toBe(1);
  const [binding] = await db.select().from(pushInstallation).where(eq(pushInstallation.fid, fid));
  expect(binding).toMatchObject({ enabled: false, bindingVersion: 2 });

  // 슈퍼가 잠긴 장애 상황에서도 중단 모드로 회수할 수 있다.
  await db.insert(auth.session).values({ ...session, token: createEntityId() });
  await db
    .update(auth.twoFactor)
    .set({ lockedUntil: expiresAt })
    .where(eq(auth.twoFactor.userId, userId));
  expect((await run("cutover")).output).toContain("SUPER_NOT_READY");
  const abort = JSON.parse((await run("abort")).output);
  expect(abort.superReady).toBe(false);
  expect((await apply(abort.confirm, "abort")).exit).toBe(0);
  expect(await current()).toBe(0);
  expect(await revocations()).toEqual([
    evidence,
    {
      ...evidence,
      details: {
        scope: "all-console",
        mode: "abort",
        sessions: 1,
        loginProofs: 0,
        operators: 0,
        push: 0,
      },
    },
  ]);
}, 60000);
