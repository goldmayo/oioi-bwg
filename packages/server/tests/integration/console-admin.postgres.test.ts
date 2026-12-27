import { randomBytes } from "node:crypto";
import { adminOverviewSchema, type AdminOverview } from "@oioi-bwg/contracts/console-admin";
import { eq } from "drizzle-orm";
import { generateSync } from "otplib";
import { afterAll, afterEach, expect, test, vi } from "vitest";
import { auditAction } from "../../src/audit/console-actions";
import { InvitationSubmissionRejected } from "../../src/errors/invitation-submission-rejected";
import * as audit from "../../src/repositories/console-audit-repository";
import * as roles from "../../src/repositories/console-role-repository";
import { manageConsoleAdmins } from "../../src/services/console-admin-management";
import {
  issueAdminRecovery,
  beginAdminRecovery,
  completeAdminRecovery,
} from "../../src/services/console-admin-recovery";
import { createConsoleRequestAuthorization } from "../../src/services/console-request-authorization";
import * as operator from "../../src/services/operator-auth-service";
import {
  beginConsoleLogin,
  completeConsoleLogin,
  logoutConsoleAdmin,
} from "../../src/services/console-login-service";
import { encryptAdminMfaSecret } from "../../src/auth/admin-mfa-crypto";
import { generateAdminMfaSecret } from "../../src/auth/admin-mfa-totp";
import { consolePassword } from "../../src/auth/console-credential-migration";
import { getDatabase } from "../../src/db";
import { createEntityId } from "../../src/db/entity-id";
import {
  account,
  adminMfa,
  consoleAdminEvent,
  consoleAdminRegistration,
  consoleAuditEvent,
  consoleAuthSchema as auth,
  passwordCredential,
} from "../../src/db/schema";
import * as repo from "../../src/repositories/console-admin-repository";
import { findConsolePasswordCredential } from "../../src/repositories/auth-repository";
import { findConsoleAuthorizationFacts } from "../../src/repositories/admin-mfa-repository";
import {
  issueFirstSuper,
  beginAdminEnrollment,
  completeAdminEnrollment,
} from "../../src/services/console-admin-enrollment";
import {
  changeConsoleAccountAccess,
  resetConsoleMfa,
} from "../../src/services/console-mfa-revocation-service";

const url = new URL(process.env.DATABASE_URL ?? "http://invalid");
if (
  !["postgres:", "postgresql:"].includes(url.protocol) ||
  url.search ||
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  !/^\/oioi_m7_test_[a-z0-9_]+$/.test(url.pathname)
)
  throw new Error("Refusing non-isolated database");
const db = getDatabase();
afterAll(() => db.$client.end());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const denied = { code: "FORBIDDEN" };
const password = randomBytes(10).toString("hex") + "Aa1!";
const hash = consolePassword.hash(password);
const address = () => createEntityId() + "@example.invalid";

async function setup() {
  const id = createEntityId(),
    email = address(),
    seed = generateAdminMfaSecret(),
    recipient = address();
  const config = {
    baseURL: "http://localhost:3001",
    organizationId: createEntityId(),
    secret: randomBytes(32).toString("hex"),
    mfaKey: randomBytes(32),
  };
  const now = new Date().toISOString();
  await db.insert(account).values({ id, role: "ADMIN", status: "ACTIVE" });
  await db.insert(passwordCredential).values({
    accountId: id,
    email,
    passwordHash: await hash,
    emailVerifiedAt: now,
    passwordChangedAt: now,
  });
  await db.insert(adminMfa).values({
    accountId: id,
    version: 1,
    lastUsedStep: 1,
    enabledAt: now,
    encryptedSecret: encryptAdminMfaSecret(id, seed, config.mfaKey),
  });
  let token = "";
  await issueFirstSuper(
    config,
    { email, password, otp: generateSync({ secret: seed }) },
    recipient,
    async (to, value) => {
      expect(to).toBe(recipient);
      token = value;
    },
  );
  const enroll = await beginAdminEnrollment(config, token);
  const finish = (otp = generateSync({ secret: enroll.secret })) =>
    completeAdminEnrollment(config, token, { ...enroll, password, otp });
  return { config, token, recipient, finish, seed: enroll.secret };
}

test("최초 등록의 링크·MFA·경합을 확인하고 기존 관리자 로그인과 마지막 슈퍼 회수를 막는다", async () => {
  const { config, token, recipient, finish } = await setup();
  await expect(beginAdminEnrollment(config, token + "x")).rejects.toMatchObject(denied);
  await expect(finish("invalid")).rejects.toMatchObject(denied);
  expect(await db.$count(auth.user, eq(auth.user.email, recipient))).toBe(0);
  const results = await Promise.allSettled([finish(), finish()]);
  expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  const id = results.find((r) => r.status === "fulfilled")!.value.accountId;
  await expect(beginAdminEnrollment(config, token)).rejects.toMatchObject(denied);
  expect(await findConsolePasswordCredential(db, recipient)).toBeUndefined();
  expect(await findConsoleAuthorizationFacts(db, id)).toBeUndefined();
  expect(await db.$count(consoleAdminEvent, eq(consoleAdminEvent.targetId, id))).toBe(1);
  await expect(resetConsoleMfa(id, 1)).rejects.toMatchObject(denied);
  await expect(
    changeConsoleAccountAccess(
      id,
      { role: "ADMIN", status: "ACTIVE", version: 1 },
      { role: "ADMIN", status: "SUSPENDED" },
    ),
  ).rejects.toMatchObject(denied);
});

test("감사 기록에 실패하면 계정과 등록 증명 소모를 함께 되돌린다", async () => {
  const { recipient, finish } = await setup();
  const spy = vi.spyOn(repo, "recordAdminEvent").mockRejectedValueOnce(new Error("private sql"));
  try {
    await expect(finish()).rejects.toThrow(/^CONSOLE_ADMIN_OPERATION_FAILED$/);
  } finally {
    spy.mockRestore();
  }
  expect(await db.$count(auth.user, eq(auth.user.email, recipient))).toBe(0);
  await finish();
});

async function management() {
  const { config, finish, seed, recipient } = await setup();
  const { accountId } = await finish();
  vi.useFakeTimers({ toFake: ["Date"] });
  const login = async (email: string, secret: string) => {
    vi.setSystemTime(Date.now() + 30000);
    const challenge = await beginConsoleLogin(config, email, password);
    const value = challenge.slice(challenge.indexOf("=") + 1).split(";")[0]!;
    const session = await completeConsoleLogin(config, value, generateSync({ secret }));
    return session.split(";")[0]!;
  };
  const cookie = await login(recipient, seed);
  const deliveries: string[] = [];
  const deliver = async (_email: string, token: string) => {
    deliveries.push(token);
  };
  const run = (
    cmd: Parameters<typeof manageConsoleAdmins>[2],
    session = cookie,
    send = deliver,
    channel: "mail" | "local" = "mail",
  ) => manageConsoleAdmins(config, session, cmd, { channel, deliver: send });
  return { config, accountId, run, login, deliveries, cookie, recipient };
}

function auditRows(organizationId: string) {
  return db
    .select()
    .from(consoleAuditEvent)
    .where(eq(consoleAuditEvent.organizationId, organizationId))
    .orderBy(consoleAuditEvent.createdAt, consoleAuditEvent.id);
}

async function recovery(
  config: Parameters<typeof issueAdminRecovery>[0],
  accountId: string,
  expectedVersion = 1,
) {
  const requestId = createEntityId();
  let token = "";
  await issueAdminRecovery(
    config,
    { accountId, expectedVersion, requestId, operatorUid: 1000 },
    async (value) => {
      token = value;
    },
  );
  return { token, requestId };
}

async function connections(
  config: Parameters<typeof createConsoleRequestAuthorization>[0],
  cookie: string,
) {
  const { context, mfaVersion, consoleSession } =
    await createConsoleRequestAuthorization(config)(cookie);
  const { organizationId } = config;
  async function approve() {
    const grant = await operator.createOperatorGrant(new Date(), organizationId);
    await operator.approveOperatorGrant(
      context,
      mfaVersion,
      grant.userCode,
      new Date(),
      consoleSession,
    );
    return () => operator.exchangeOperatorGrant(grant.deviceCode, new Date(), organizationId);
  }
  const result = await (await approve())();
  if (result.status !== "authorized") throw new Error("Missing operator token");
  const use = () => operator.authorizeOperatorToken(result.accessToken, new Date(), organizationId);
  const exchange = await approve();
  return {
    use,
    async expectRevoked() {
      for (const action of [use, exchange])
        await expect(action()).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    },
  };
}

test("마지막 슈퍼는 본인 확인 후 새 인증기로만 로그인하며 감사 실패 시 이전 상태를 보존한다", async () => {
  const { config, accountId, run, recipient, login, cookie: original } = await management();
  const linked = await connections(config, original);
  expect((await linked.use()).context.ability.can("manage", "all")).toBe(false);
  const pending = (await beginConsoleLogin(config, recipient, password))
    .split(";")[0]!
    .split("=")[1]!;
  const { token, requestId } = await recovery(config, accountId);
  await expect(beginAdminEnrollment(config, token)).rejects.toMatchObject(denied);
  await expect(beginAdminRecovery(config, token, "wrong")).rejects.toMatchObject(denied);
  const setup = await beginAdminRecovery(config, token, password);
  await expect(beginAdminRecovery(config, token, password)).rejects.toMatchObject(denied);
  const input = { ...setup, otp: generateSync({ secret: setup.secret }) };
  const finish = () => completeAdminRecovery(config, token, input);
  await expect(
    completeAdminRecovery(config, token, { ...input, secret: generateAdminMfaSecret() }),
  ).rejects.toMatchObject(denied);
  await expect(
    completeAdminRecovery(config, token, { ...input, otp: "bad" }),
  ).rejects.toMatchObject(denied);
  vi.spyOn(repo, "recordAdminEvent").mockRejectedValueOnce(new Error("private"));
  await expect(finish()).rejects.toThrow(/^CONSOLE_ADMIN_OPERATION_FAILED$/);
  await expect(run({ action: "list" })).resolves.toBeDefined();
  const outcomes = await Promise.allSettled([finish(), finish()]);
  expect(outcomes.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  await expect(finish()).rejects.toMatchObject(denied);
  await expect(run({ action: "list" })).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  await linked.expectRevoked();
  const recovered = (await auditRows(config.organizationId)).filter(
    (row) => row.action === auditAction.operatorRevoked,
  );
  expect(recovered).toHaveLength(2);
  for (const row of recovered)
    expect(row).toMatchObject({
      channel: "console",
      actorId: accountId,
      details: { approvedBy: accountId, reason: "recovery" },
    });
  await expect(completeConsoleLogin(config, pending, input.otp)).rejects.toMatchObject({
    code: "UNAUTHENTICATED",
  });
  await expect(resetConsoleMfa(accountId, 2)).rejects.toMatchObject(denied);
  const cookie = await login(recipient, setup.secret);
  await expect(run({ action: "list" }, cookie)).resolves.toBeDefined();
  const events = await db
    .select()
    .from(consoleAdminEvent)
    .where(eq(consoleAdminEvent.recoveryRequestId, requestId));
  expect(events).toHaveLength(2);
  expect(events).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        action: "issueRecovery",
        operatorUid: 1000,
        actorId: null,
        targetId: accountId,
      }),
      expect.objectContaining({
        action: "recover",
        operatorUid: null,
        actorId: accountId,
        targetId: accountId,
      }),
    ]),
  );
});

test("재발급·전달 실패·만료·버전 불일치로 폐기된 복구 승인은 사용할 수 없다", async () => {
  const { config, accountId, run } = await management();
  await expect(recovery(config, accountId, 2)).rejects.toMatchObject(denied);
  const previous = await recovery(config, accountId);
  const approval = {
    accountId,
    expectedVersion: 1,
    requestId: createEntityId(),
    operatorUid: 1000,
  };
  let failed = "";
  await expect(
    issueAdminRecovery(config, approval, async (token) => {
      failed = token;
      throw new Error(token);
    }),
  ).rejects.toThrow(/^CONSOLE_RECOVERY_DELIVERY_FAILED$/);
  const failure = (await auditRows(config.organizationId)).find(
    (row) => row.action === auditAction.recoveryDeliveryFailed,
  );
  const issuance = () =>
    db
      .select()
      .from(consoleAdminEvent)
      .where(eq(consoleAdminEvent.recoveryRequestId, approval.requestId));
  const issued = await issuance();
  expect(issued).toMatchObject([{ action: "issueRecovery", targetId: accountId }]);
  expect(failure).toMatchObject({
    action: auditAction.recoveryDeliveryFailed,
    operatorUid: 1000,
    actorId: null,
    outcome: "failed",
    details: { adminEventId: issued[0]!.id, proofDiscarded: true },
  });
  expect(JSON.stringify(failure)).not.toContain(failed);
  for (const token of [previous.token, failed])
    await expect(beginAdminRecovery(config, token, password)).rejects.toMatchObject(denied);
  const { token } = await recovery(config, accountId);
  // 전달 실패로 증명이 사라져도 발급 원장이 같은 요청의 재전달과 새 증명 교체를 막는다.
  const redeliver = vi.fn(async () => undefined);
  await expect(issueAdminRecovery(config, approval, redeliver)).rejects.toThrow(
    /^CONSOLE_ADMIN_OPERATION_FAILED$/,
  );
  expect(redeliver).not.toHaveBeenCalled();
  expect(await issuance()).toEqual(issued);
  const setup = await beginAdminRecovery(config, token, password);
  await db
    .update(auth.verification)
    .set({ expiresAt: new Date(0) })
    .where(eq(auth.verification.id, token.split(".")[0]!));
  await expect(
    completeAdminRecovery(config, token, { ...setup, otp: generateSync({ secret: setup.secret }) }),
  ).rejects.toMatchObject(denied);
  await expect(run({ action: "list" })).resolves.toBeDefined();
});
const role = "editor";
type Permission = AdminOverview["roles"][number]["permission"];
const create = {
  action: "createRole",
  role,
  permission: { HomeCarousel: ["read"] },
} satisfies Parameters<typeof manageConsoleAdmins>[2];

test("복구 실패 감사에 장애가 나도 전달되지 않은 인증 증명을 폐기한다", async () => {
  const { config, accountId } = await management();
  let token = "";
  vi.spyOn(audit, "insertConsoleAudit").mockRejectedValueOnce(new Error("private"));
  await expect(
    issueAdminRecovery(
      config,
      { accountId, expectedVersion: 1, requestId: createEntityId(), operatorUid: 1000 },
      async (value) => {
        token = value;
        throw new Error(value);
      },
    ),
  ).rejects.toThrow(/^CONSOLE_RECOVERY_CLEANUP_FAILED$/);
  expect(token).not.toBe("");
  await expect(beginAdminRecovery(config, token, password)).rejects.toMatchObject(denied);
});

test("관리자·초대 응답은 요청마다 한 건에 가림 여부와 반환 건수·요청 경로만 남긴다", async () => {
  const { config, accountId, run } = await management();
  await run(create);
  await run({ action: "invite", role, email: address() }, undefined, undefined, "local");
  const before = await auditRows(config.organizationId);
  const sources = ["direct", "automatic", "retry"] as const;
  for (const source of sources) {
    const overview = adminOverviewSchema.parse(
      await run(source === "direct" ? { action: "list" } : { action: "list", source }),
    );
    expect(overview.members).toHaveLength(1);
    expect(overview.invitations).toHaveLength(1);
  }
  const records = (await auditRows(config.organizationId)).slice(before.length);
  expect(records).toMatchObject(
    sources.map(() => ({
      actorId: accountId,
      channel: "console",
      action: auditAction.adminListResponse,
      outcome: "responded",
    })),
  );
  expect(records.map((row) => row.details)).toEqual(
    sources.map((source) => ({ source, masked: true, memberCount: 1, invitationCount: 1 })),
  );
});

test("마스킹 검증이나 기록이 실패하면 목록과 성공 이력을 남기지 않고 재시도하지 않는다", async () => {
  const { config, accountId, recipient, run } = await management();
  const before = await auditRows(config.organizationId);
  const write = vi.spyOn(audit, "insertConsoleAudit");
  vi.spyOn(roles, "managementOverview").mockResolvedValueOnce({
    members: [{ userId: accountId, role: "super_admin", email: recipient }],
    invitations: [],
    roles: [],
  });
  await expect(run({ action: "list" })).rejects.toThrow(/^CONSOLE_ADMIN_OPERATION_FAILED$/);
  expect(write).not.toHaveBeenCalled();
  write.mockRejectedValueOnce(new Error(recipient));
  await expect(run({ action: "list" })).rejects.toThrow(/^CONSOLE_ADMIN_OPERATION_FAILED$/);
  expect(write).toHaveBeenCalledOnce();
  expect(await auditRows(config.organizationId)).toEqual(before);
});

test("동일한 복합 권한의 재저장·순서 변경은 이력을 늘리지 않고 실제 변경만 기록한다", async () => {
  const { run } = await management();
  const permission = {
    HomeCarousel: ["read", "upload"],
    WaveformSource: ["read", "register"],
  } satisfies Permission;
  await run({ ...create, permission });
  const list = async () => adminOverviewSchema.parse(await run({ action: "list" })).roles;
  const [saved] = await list();
  if (!saved) throw new Error("Missing role");
  expect(saved.permission).toEqual(permission);
  await run({ action: "updateRole", role: saved.role, permission: saved.permission });
  await run({
    action: "updateRole",
    role: saved.role,
    permission: { ...permission, HomeCarousel: ["upload", "read"] },
  });
  expect(await list()).toEqual([saved]);
  await run({ ...create, action: "updateRole" });
  const events = await db
    .select({ action: consoleAdminEvent.action, actions: consoleAdminEvent.actions })
    .from(consoleAdminEvent)
    .where(eq(consoleAdminEvent.targetId, saved.id));
  const actions = [
    "HomeCarousel:read",
    "HomeCarousel:upload",
    "WaveformSource:read",
    "WaveformSource:register",
  ];
  expect(events).toHaveLength(2);
  expect(events).toEqual(
    expect.arrayContaining([
      { action: "createRole", actions },
      { action: "updateRole", actions: ["HomeCarousel:read"] },
    ]),
  );
});

test("파형 전용 역할은 감사 실패 시 연결을 유지하고 권한 재부여 후에도 회수한 승인은 살아나지 않는다", async () => {
  const { config, accountId, run, login, deliveries } = await management();
  const email = address();
  const permission = { WaveformSource: ["read", "register"] } satisfies Permission;
  await run({ ...create, permission });
  await expect(run({ action: "list" })).resolves.toMatchObject({
    roles: [{ role, permission }],
  });
  await run({ action: "invite", role, email });
  const token = deliveries[0]!;
  const enrollment = await beginAdminEnrollment(config, token);
  const { accountId: userId } = await completeAdminEnrollment(config, token, {
    ...enrollment,
    password,
    otp: generateSync({ secret: enrollment.secret }),
  });
  const cookie = await login(email, enrollment.secret);
  const authorize = createConsoleRequestAuthorization(config);
  const { context } = await authorize(cookie);
  expect(context.ability.can("read", "HomeCarousel")).toBe(false);
  expect(context.ability.can("manage", "all")).toBe(false);
  await expect(run({ action: "list" }, cookie)).rejects.toMatchObject(denied);
  const linked = await connections(config, cookie);
  const revoked = async () =>
    (await auditRows(config.organizationId)).filter(
      (row) => row.action === auditAction.operatorRevoked,
    );
  const remove = () => run({ ...create, action: "updateRole" });
  vi.spyOn(repo, "recordAdminEvent").mockRejectedValueOnce(new Error("private"));
  await expect(remove()).rejects.toThrow("CONSOLE_ADMIN_OPERATION_FAILED");
  expect(await revoked()).toEqual([]);
  expect((await linked.use()).context.ability.can("register", "WaveformSource")).toBe(true);
  await remove();
  expect((await authorize(cookie)).context.ability.can("register", "WaveformSource")).toBe(false);
  await run({ action: "updateRole", role, permission });
  await linked.expectRevoked();
  const active = await connections(config, cookie);
  vi.spyOn(audit, "insertConsoleAudit").mockRejectedValueOnce(new Error("private"));
  await expect(run({ action: "revoke", userId })).rejects.toThrow("CONSOLE_ADMIN_OPERATION_FAILED");
  expect((await active.use()).context.ability.can("register", "WaveformSource")).toBe(true);
  await run({ action: "revoke", userId });
  await active.expectRevoked();
  await run({ action: "assign", userId, role });
  await expect(authorize(cookie)).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  await active.expectRevoked();
  const next = await login(email, enrollment.secret);
  const previous = await connections(config, next);
  await run({ action: "assign", userId, role });
  expect((await previous.use()).context).toMatchObject({
    channel: "operator",
    organizationId: config.organizationId,
  });
  await run({ ...create, role: "replacement", permission });
  await run({ action: "assign", userId, role: "replacement" });
  await previous.expectRevoked();
  const restored = await connections(config, next);
  await changeConsoleAccountAccess(
    userId,
    { role: "ADMIN", status: "ACTIVE", version: 1 },
    { role: "ADMIN", status: "SUSPENDED" },
  );
  await restored.expectRevoked();
  const rows = await revoked();
  expect(rows).toHaveLength(8);
  for (const row of rows.slice(0, 4))
    expect(row).toMatchObject({
      channel: "console",
      actorId: accountId,
      details: { approvedBy: userId, reason: "roleRevoked" },
    });
  for (const row of rows.slice(4, 6))
    expect(row).toMatchObject({
      channel: "console",
      actorId: accountId,
      details: { approvedBy: userId, reason: "roleReplaced" },
    });
  for (const row of rows.slice(6))
    expect(row).toMatchObject({
      channel: "host",
      operatorUid: process.getuid?.(),
      details: { approvedBy: userId, reason: "suspension" },
    });
  const approved = (await auditRows(config.organizationId)).filter(
    (row) => row.action === auditAction.operatorApproved,
  );
  const ids = (events: typeof rows) =>
    events.map((e) => (e.details as { connectionId: string }).connectionId).sort();
  expect(ids(rows)).toEqual(ids(approved));
});

test("슈퍼 인증 후 초대 수락, 역할 변경, 배정, 회수와 삭제를 검증한다", async () => {
  const { config, accountId, run, login, deliveries } = await management();
  const email = address();
  await run(create);
  await expect(run({ ...create, role: "SUPER_ADMIN" })).rejects.toMatchObject(denied);
  await expect(run({ action: "revoke", userId: accountId })).rejects.toMatchObject(denied);
  await run({ action: "invite", email, role });
  await expect(run({ action: "deleteRole", role })).rejects.toMatchObject(denied);
  const token = deliveries[0]!;
  const challenge = await beginAdminEnrollment(config, token);
  await run({ action: "updateRole", role, permission: { HomeCarousel: ["read", "update"] } });
  const { accountId: userId } = await completeAdminEnrollment(config, token, {
    ...challenge,
    password,
    otp: generateSync({ secret: challenge.secret }),
  });
  await expect(beginAdminEnrollment(config, token)).rejects.toMatchObject(denied);
  const cookie = await login(email, challenge.secret);
  const { context } = await createConsoleRequestAuthorization(config)(cookie);
  expect(context.ability.can("update", "HomeCarousel")).toBe(true);
  expect(context.ability.can("upload", "HomeCarousel")).toBe(false);
  await expect(run({ action: "list" }, cookie)).rejects.toMatchObject(denied);
  await expect(run({ action: "deleteRole", role })).rejects.toMatchObject(denied);
  // 본인 회수·위임 관리자의 목록 접근은 인가 거절이다. 사용 중인 역할 삭제는 업무 충돌이다.
  const denials = (await auditRows(config.organizationId)).filter(
    (row) => row.action === auditAction.accessDenied,
  );
  expect(denials).toMatchObject([
    { actorId: accountId, channel: "console", outcome: "denied" },
    { actorId: userId, channel: "console", outcome: "denied" },
  ]);
  for (const row of denials) expect(row.details).toEqual({ operation: "admin", code: "FORBIDDEN" });
  await run({ ...create, action: "updateRole" });
  expect(
    (await createConsoleRequestAuthorization(config)(cookie)).context.ability.can(
      "update",
      "HomeCarousel",
    ),
  ).toBe(false);
  await run({ ...create, role: "admin" });
  const { roles: definitions } = adminOverviewSchema.parse(await run({ action: "list" }));
  const previousRoleId = definitions.find((item) => item.role === role)!.id;
  const nextRoleId = definitions.find((item) => item.role === "admin")!.id;
  await run({ action: "assign", userId, role: "admin" });
  await run({ action: "assign", userId, role: "admin" });
  await run({ action: "deleteRole", role });
  await run({ action: "revoke", userId });
  expect(await db.$count(auth.session, eq(auth.session.userId, userId))).toBe(0);
  await run({ action: "assign", userId, role: "admin" });
  const list = await run({ action: "list" });
  expect(list).toMatchObject({
    members: expect.arrayContaining([
      expect.objectContaining({ userId, role: "admin", email: expect.stringContaining("***") }),
    ]),
    invitations: [],
  });
  expect(JSON.stringify(list)).not.toContain(email);
  const history = await db
    .select()
    .from(consoleAdminEvent)
    .where(eq(consoleAdminEvent.organizationId, config.organizationId));
  const [accepted] = history.filter((e) => e.action === "accept");
  const [registration] = await db
    .select()
    .from(consoleAdminRegistration)
    .where(eq(consoleAdminRegistration.accountId, userId));
  expect(accepted).toMatchObject({ actorId: accountId, targetId: userId });
  expect(registration?.invitationId).toBe(history.find((e) => e.action === "invite")!.targetId);
  const assigns = history.filter((e) => e.action === "assign");
  expect(assigns).toHaveLength(2);
  const changes = (await auditRows(config.organizationId)).filter(
    (e) => e.action === auditAction.roleReplaced || e.action === auditAction.roleRevoked,
  );
  expect(changes).toHaveLength(2);
  expect(changes[0]).toMatchObject({
    actorId: accountId,
    action: auditAction.roleReplaced,
    details: { adminEventId: expect.stringMatching(/.+/), previousRoleId, nextRoleId },
  });
  expect(assigns.map((e) => e.id)).toContain(
    (changes[0]!.details as { adminEventId: string }).adminEventId,
  );
  expect(changes[1]).toMatchObject({
    actorId: accountId,
    action: auditAction.roleRevoked,
    details: {
      adminEventId: history.find((e) => e.action === "revoke")!.id,
      previousRoleId: nextRoleId,
    },
  });
});

test("일반 관리자 복구는 기존 역할과 계정을 보존하고 멤버십이 바뀐 이전 증명을 거절한다", async () => {
  const { config, run, deliveries, login } = await management();
  const email = address();
  await run(create);
  await run({ action: "invite", email, role });
  const invitation = deliveries[0]!;
  const setup = await beginAdminEnrollment(config, invitation);
  const { accountId } = await completeAdminEnrollment(config, invitation, {
    ...setup,
    password,
    otp: generateSync({ secret: setup.secret }),
  });
  const old = await recovery(config, accountId);
  await run({ ...create, role: "admin" });
  await run({ action: "assign", userId: accountId, role: "admin" });
  await expect(beginAdminRecovery(config, old.token, password)).rejects.toMatchObject(denied);
  const { token } = await recovery(config, accountId);
  const factor = await beginAdminRecovery(config, token, password);
  await completeAdminRecovery(config, token, {
    ...factor,
    otp: generateSync({ secret: factor.secret }),
  });
  const cookie = await login(email, factor.secret);
  const { context, mfaVersion } = await createConsoleRequestAuthorization(config)(cookie);
  expect(mfaVersion).toBe(2);
  expect(context.user.id).toBe(accountId);
  expect(context.ability.can("read", "HomeCarousel")).toBe(true);
  await expect(run({ action: "list" }, cookie)).rejects.toMatchObject(denied);
});

test("등록 중 만료된 초대로는 계정을 만들 수 없다", async () => {
  const { config, run, deliveries } = await management();
  const email = address();
  await run(create);
  const result = await run({ action: "invite", email, role });
  if (!("targetId" in result) || !result.targetId) throw new Error("missing invitation");
  const token = deliveries[0]!;
  const enrollment = await beginAdminEnrollment(config, token);
  await db
    .update(auth.invitation)
    .set({ expiresAt: new Date(0) })
    .where(eq(auth.invitation.id, result.targetId));
  await expect(
    completeAdminEnrollment(config, token, {
      ...enrollment,
      password,
      otp: generateSync({ secret: enrollment.secret }),
    }),
  ).rejects.toMatchObject(denied);
  expect(await db.$count(auth.user, eq(auth.user.email, email))).toBe(0);
});

test("최근 MFA 시간이 지나면 조회만 허용하고 로그아웃 후에는 같은 쿠키로도 조회할 수 없다", async () => {
  const { config, run, cookie } = await management();
  const linked = await connections(config, cookie);
  vi.setSystemTime(Date.now() + 16 * 60 * 1000);
  await expect(run(create)).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  await expect(run({ action: "list" })).resolves.toMatchObject({ roles: [] });
  await logoutConsoleAdmin(config, cookie);
  await linked.expectRevoked();
  expect(
    (await auditRows(config.organizationId)).some((e) => e.action === auditAction.operatorRevoked),
  ).toBe(false);
  await expect(run({ action: "list" })).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
});

test.each(["MFA", "멤버십"])(
  "초대자의 %s 변경으로 자격을 잃으면 재발급과 진행 중인 수락을 거절한다",
  async (change) => {
    const { config, accountId, run, deliveries } = await management();
    await run(create);
    const email = address();
    const invite = await run({ action: "invite", role, email });
    if (!("targetId" in invite) || !invite.targetId) throw new Error("Missing invitation");
    const token = deliveries[0]!;
    const enrollment = await beginAdminEnrollment(config, token);
    // 합성 자료에서 발급과 수락 사이에 현재 자격이 달라진 상황을 만든다.
    if (change === "MFA") {
      await db.update(adminMfa).set({ version: 2 }).where(eq(adminMfa.accountId, accountId));
    } else {
      await db.update(auth.member).set({ role }).where(eq(auth.member.userId, accountId));
    }
    const before = await auditRows(config.organizationId);
    await expect(run({ action: "list" })).rejects.toMatchObject(denied);
    await expect(run({ action: "resend", invitationId: invite.targetId })).rejects.toMatchObject(
      denied,
    );
    expect(deliveries).toHaveLength(1);
    const after = await auditRows(config.organizationId);
    if (change === "MFA") expect(after).toEqual(before);
    else
      expect(after.slice(before.length).map((event) => event.action)).toEqual([
        auditAction.accessDenied,
        auditAction.accessDenied,
      ]);
    await expect(
      completeAdminEnrollment(config, token, {
        ...enrollment,
        password,
        otp: generateSync({ secret: enrollment.secret }),
      }),
    ).rejects.toMatchObject(denied);
    expect(await db.$count(auth.user, eq(auth.user.email, email))).toBe(0);
  },
);

test("커밋 직후 제출 전 중단은 대기 초대와 요청만 남기고 수동 재발급 때 기존 증명을 교체한다", async () => {
  const { config, run, deliveries } = await management();
  await run(create);
  const before = await auditRows(config.organizationId);
  const read = vi.spyOn(repo, "loadGrant").mockRejectedValueOnce(new Error("interrupted"));
  await expect(run({ action: "invite", email: address(), role })).rejects.toThrow(
    /^CONSOLE_ADMIN_OPERATION_FAILED$/,
  );
  expect(deliveries).toHaveLength(0);
  const grantId = read.mock.calls[0]![1];
  expect(await repo.loadGrant(db, grantId)).toBeDefined();
  const requests = (await auditRows(config.organizationId)).slice(before.length);
  expect(requests.map((row) => row.action)).toEqual([auditAction.mailRequested]);
  const overview = await run({ action: "list" });
  if (!("invitations" in overview)) throw new Error("Missing overview");
  expect(overview.invitations).toHaveLength(1);
  await run({ action: "resend", invitationId: overview.invitations[0]!.id });
  expect(deliveries).toHaveLength(1);
  expect(await repo.loadGrant(db, grantId)).toBeUndefined();
  await beginAdminEnrollment(config, deliveries[0]!);
  const records = await auditRows(config.organizationId);
  const issued = records.filter((row) => row.action === auditAction.mailRequested);
  expect(issued).toHaveLength(2);
  expect(records.filter((row) => row.action === auditAction.mailSubmission)).toMatchObject([
    { outcome: "submitted", details: { requestId: issued[1]!.id } },
  ]);
});

test("제출 요청은 초대와 함께 커밋하고 확정되지 않은 결과를 재시도하거나 성공으로 기록하지 않는다", async () => {
  const { config, run, deliveries } = await management();
  const before = await auditRows(config.organizationId);
  await run(create);
  const invite = { action: "invite", role, email: address() } as const;
  const fail = () =>
    vi.spyOn(audit, "insertConsoleAudit").mockRejectedValueOnce(new Error("private"));
  fail();
  await expect(run(invite)).rejects.toThrow(/^CONSOLE_ADMIN_OPERATION_FAILED$/);
  expect(deliveries).toHaveLength(0);
  expect(await auditRows(config.organizationId)).toEqual(before);
  const unconfirmed = await run(invite, undefined, async (_email, token) => {
    deliveries.push(token);
    throw new Error("timeout");
  });
  expect(deliveries).toHaveLength(1);
  const originalToken = deliveries[0]!;
  await beginAdminEnrollment(config, originalToken);
  expect(unconfirmed).toMatchObject({ delivery: "failed" });
  if (!("targetId" in unconfirmed) || !unconfirmed.targetId) throw new Error("Missing invitation");
  const resend = { action: "resend", invitationId: unconfirmed.targetId } as const;
  fail();
  await expect(run(resend)).rejects.toThrow(/^CONSOLE_ADMIN_OPERATION_FAILED$/);
  await beginAdminEnrollment(config, originalToken);
  const submit = vi.fn(async (_email: string, token: string) => {
    deliveries.push(token);
    fail();
  });
  await expect(run(resend, undefined, submit)).rejects.toThrow(/^CONSOLE_ADMIN_OPERATION_FAILED$/);
  expect(submit).toHaveBeenCalledOnce();
  await expect(beginAdminEnrollment(config, originalToken)).rejects.toMatchObject(denied);
  expect(
    (await auditRows(config.organizationId)).slice(before.length).map((row) => row.action),
  ).toEqual([auditAction.mailRequested, auditAction.invitationResent, auditAction.mailRequested]);
  expect(
    await db.$count(consoleAdminEvent, eq(consoleAdminEvent.targetId, resend.invitationId)),
  ).toBe(2);
  // 결과 감사 저장만 실패했다. 수신자가 받은 최신 링크는 한 번 사용할 수 있다.
  const latestToken = deliveries[1]!;
  const enrollment = await beginAdminEnrollment(config, latestToken);
  await completeAdminEnrollment(config, latestToken, {
    ...enrollment,
    password,
    otp: generateSync({ secret: enrollment.secret }),
  });
  await expect(beginAdminEnrollment(config, latestToken)).rejects.toMatchObject(denied);
  await expect(run(resend)).rejects.toMatchObject(denied);
  expect(deliveries).toHaveLength(2);
});

test("제출 중 취소하고 같은 주소를 재초대해도 늦은 접수 기록은 이전 링크를 되살리지 않는다", async () => {
  const { config, run, deliveries } = await management();
  await run(create);
  const invite = { action: "invite", role, email: address() } as const;
  let firstId = "";
  let replacementId = "";
  const first = await run(invite, undefined, async (_email, token) => {
    deliveries.push(token);
    const overview = await run({ action: "list" });
    if (!("invitations" in overview)) throw new Error("Missing overview");
    firstId = overview.invitations[0]!.id;
    await run({ action: "cancel", invitationId: firstId });
    const replacement = await run(invite);
    if (!("targetId" in replacement) || !replacement.targetId)
      throw new Error("Missing invitation");
    replacementId = replacement.targetId;
  });
  expect(first).toMatchObject({ targetId: firstId, delivery: "submitted" });
  expect(replacementId).not.toBe(firstId);
  expect(deliveries).toHaveLength(2);
  await expect(beginAdminEnrollment(config, deliveries[0]!)).rejects.toMatchObject(denied);
  await beginAdminEnrollment(config, deliveries[1]!);
  const records = await auditRows(config.organizationId);
  const requests = records.filter((row) => row.action === auditAction.mailRequested);
  expect(requests).toHaveLength(2);
  expect(
    records.filter((row) => row.action === auditAction.mailSubmission).map((row) => row.details),
  ).toEqual([{ requestId: requests[1]!.id }, { requestId: requests[0]!.id }]);
});

test("보호 파일에 쓰는 로컬 초대는 메일 제출로 기록하지 않는다", async () => {
  const { config, run, deliveries } = await management();
  const before = await auditRows(config.organizationId);
  await run(create);
  await run({ action: "invite", role, email: address() }, undefined, undefined, "local");
  expect(deliveries).toHaveLength(1);
  expect(await auditRows(config.organizationId)).toEqual(before);
});

test("역할 및 초대 감사 실패를 롤백하고 취소된 등록을 차단한다", async () => {
  const { config, run, deliveries } = await management();
  const fail = () => vi.spyOn(repo, "recordAdminEvent").mockRejectedValueOnce(new Error("private"));
  fail();
  await expect(run(create)).rejects.toThrow("CONSOLE_ADMIN_OPERATION_FAILED");
  await run(create);
  const invite = { action: "invite", role, email: address() } as const;
  fail();
  await expect(run(invite)).rejects.toThrow("CONSOLE_ADMIN_OPERATION_FAILED");
  expect(deliveries).toHaveLength(0);
  const failed = await run(invite, undefined, async () => {
    throw new InvitationSubmissionRejected();
  });
  expect(failed).toMatchObject({ delivery: "failed" });
  if (!("targetId" in failed) || !failed.targetId) throw new Error("missing invitation");
  const result = await run({ action: "resend", invitationId: failed.targetId });
  if (!("targetId" in result) || !result.targetId) throw new Error("missing invitation");
  await run({ action: "resend", invitationId: failed.targetId });
  const records = await auditRows(config.organizationId);
  const invites = await db
    .select()
    .from(consoleAdminEvent)
    .where(eq(consoleAdminEvent.targetId, failed.targetId))
    .orderBy(consoleAdminEvent.createdAt, consoleAdminEvent.id);
  expect(invites).toHaveLength(3);
  const requests = records.filter((e) => e.action === auditAction.mailRequested);
  expect(requests.map((e) => e.details)).toEqual(invites.map((e) => ({ adminEventId: e.id })));
  expect(
    records.filter((e) => e.action === auditAction.invitationResent).map((e) => e.details),
  ).toEqual(invites.slice(1).map((e) => ({ adminEventId: e.id })));
  expect(records.filter((e) => e.action === auditAction.mailSubmission)).toMatchObject(
    requests.map((e, i) => ({
      details: { requestId: e.id },
      outcome: i === 0 ? "failed" : "submitted",
    })),
  );
  for (const secret of [invite.email, ...deliveries, password])
    expect(JSON.stringify(records)).not.toContain(secret);
  await expect(beginAdminEnrollment(config, deliveries[0]!)).rejects.toMatchObject(denied);
  const token = deliveries[1]!;
  const enrollment = await beginAdminEnrollment(config, token);
  await run({ action: "cancel", invitationId: result.targetId });
  await expect(
    completeAdminEnrollment(config, token, {
      ...enrollment,
      password,
      otp: generateSync({ secret: enrollment.secret }),
    }),
  ).rejects.toMatchObject(denied);
  await run({ action: "deleteRole", role });
});
