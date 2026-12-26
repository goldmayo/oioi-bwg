import { createHash, randomBytes } from "node:crypto";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq, inArray, sql } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { buildAbility } from "../../src/auth/ability";
import { auditAction } from "../../src/audit/console-actions";
import * as auth from "../../src/services/operator-auth-service";
import { resetConsoleMfa } from "../../src/services/console-mfa-revocation-service";
import { createEntityId } from "../../src/db/entity-id";
import * as schema from "../../src/db/schema";
import * as sessions from "../../src/repositories/operator-session-repository";
import * as audit from "../../src/repositories/console-audit-repository";

vi.mock("../../src/db", () => ({ getDatabase: () => db }));
const url = new URL(process.env.DATABASE_URL ?? "http://invalid");
if (
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  !/^\/oioi_m7_test_[a-z0-9_]+$/.test(url.pathname)
)
  throw new Error("Isolated local operator database required");
const client = postgres(url.toString(), { max: 4 });
const db = drizzle(client, { schema });
const accountId = createEntityId();
const ids: string[] = [];
const now = "2026-10-31T00:00:00.000Z";
const hash = () => createHash("sha256").update(randomBytes(32)).digest("hex");
async function pending(expiresAt = "2026-10-31T00:10:00.000Z") {
  const row = await sessions.insertOperatorSession(db, {
    deviceHash: hash(),
    userCodeHash: hash(),
    createdAt: now,
    expiresAt,
  });
  ids.push(row.id);
  return row;
}
beforeAll(async () => {
  await db.insert(schema.account).values({ id: accountId, role: "ADMIN", status: "ACTIVE" });
});
afterAll(async () => {
  if (ids.length)
    await db.delete(schema.operatorSession).where(inArray(schema.operatorSession.id, ids));
  await db.delete(schema.adminMfa).where(eq(schema.adminMfa.accountId, accountId));
  await db.delete(schema.account).where(eq(schema.account.id, accountId));
  await client.end();
});
test("미승인 연결은 token을 발급하지 않으며 승인자는 한 번만 정한다", async () => {
  const row = await pending();
  const token = { tokenHash: hash(), tokenExpiresAt: "2026-10-31T08:00:00.000Z" };
  expect(await sessions.exchangeOperatorSession(db, row.deviceHash, token, now)).toBeUndefined();
  expect(
    await sessions.approveOperatorSession(db, row.userCodeHash, { accountId, mfaVersion: 1 }, now),
  ).toMatchObject({ accountId, mfaVersion: 1 });
  expect(
    await sessions.approveOperatorSession(db, row.userCodeHash, { accountId, mfaVersion: 2 }, now),
  ).toBeUndefined();
});
test("동시 token 교환은 한 번만 성공하고 재교환·로그아웃 뒤 사용을 거절한다", async () => {
  const row = await pending();
  await sessions.approveOperatorSession(db, row.userCodeHash, { accountId, mfaVersion: 1 }, now);
  const tokens = [hash(), hash()];
  const results = await Promise.all(
    tokens.map((tokenHash) =>
      sessions.exchangeOperatorSession(
        db,
        row.deviceHash,
        { tokenHash, tokenExpiresAt: "2026-10-31T08:00:00.000Z" },
        now,
      ),
    ),
  );
  expect(results.filter(Boolean)).toHaveLength(1);
  const applied = results.find(Boolean)!;
  expect(await sessions.findOperatorSessionByToken(db, applied.tokenHash!, now)).toMatchObject({
    id: row.id,
  });
  expect(
    await sessions.exchangeOperatorSession(
      db,
      row.deviceHash,
      { tokenHash: hash(), tokenExpiresAt: "2026-10-31T08:00:00.000Z" },
      now,
    ),
  ).toBeUndefined();
  expect(await sessions.revokeOperatorSession(db, applied.tokenHash!, now)).toEqual({ id: row.id });
  expect(await sessions.findOperatorSessionByToken(db, applied.tokenHash!, now)).toBeUndefined();
});
test("grant·token의 정확한 만료 시각에는 승인·교환·인증을 허용하지 않는다", async () => {
  const row = await pending();
  expect(
    await sessions.approveOperatorSession(
      db,
      row.userCodeHash,
      { accountId, mfaVersion: 1 },
      row.expiresAt,
    ),
  ).toBeUndefined();
  await sessions.approveOperatorSession(db, row.userCodeHash, { accountId, mfaVersion: 1 }, now);
  expect(
    await sessions.exchangeOperatorSession(
      db,
      row.deviceHash,
      { tokenHash: hash(), tokenExpiresAt: "2026-10-31T08:00:00.000Z" },
      row.expiresAt,
    ),
  ).toBeUndefined();
  const tokenHash = hash();
  await sessions.exchangeOperatorSession(
    db,
    row.deviceHash,
    { tokenHash, tokenExpiresAt: "2026-10-31T08:00:00.000Z" },
    now,
  );
  expect(
    await sessions.findOperatorSessionByToken(db, tokenHash, "2026-10-31T08:00:00.000Z"),
  ).toBeUndefined();
});
test("DB도 해시 형식과 불완전한 승인·교환 상태를 거절한다", async () => {
  const row = await pending();
  for (const changes of [
    { deviceHash: "raw-secret" },
    { accountId },
    { approvedAt: now },
    { mfaVersion: 0 },
    { tokenHash: hash() },
    { exchangedAt: now },
    { revokedAt: now },
  ]) {
    await expect(
      db.update(schema.operatorSession).set(changes).where(eq(schema.operatorSession.id, row.id)),
    ).rejects.toMatchObject({ cause: { code: "23514" } });
  }
});
test("grant 만료만으로 활성 token을 정리하지 않으며 보존 기한 뒤에만 삭제한다", async () => {
  const row = await pending();
  await sessions.approveOperatorSession(db, row.userCodeHash, { accountId, mfaVersion: 1 }, now);
  const tokenHash = hash();
  await sessions.exchangeOperatorSession(
    db,
    row.deviceHash,
    { tokenHash, tokenExpiresAt: "2026-10-31T08:00:00.000Z" },
    now,
  );
  await sessions.purgeOperatorSessions(db, "2026-10-31T01:00:00.000Z");
  expect(
    await sessions.findOperatorSessionByToken(db, tokenHash, "2026-10-31T01:00:00.000Z"),
  ).toBeTruthy();
  await sessions.purgeOperatorSessions(db, "2026-11-01T08:00:00.000Z");
  expect(await sessions.findOperatorSessionByDevice(db, row.deviceHash)).toBeUndefined();
});

const context = (role: "ADMIN" | "USER" = "ADMIN") => ({
  user: { id: accountId },
  ability: buildAbility({ accountId, role }),
  organizationId: null,
});
const time = new Date(now);
beforeEach(async () => {
  await db
    .update(schema.account)
    .set({ role: "ADMIN", status: "ACTIVE" })
    .where(eq(schema.account.id, accountId));
  await db
    .insert(schema.adminMfa)
    .values({
      accountId,
      encryptedSecret: "local-service-fixture",
      enabledAt: now,
      lastUsedStep: 1,
      version: 1,
    })
    .onConflictDoUpdate({
      target: schema.adminMfa.accountId,
      set: {
        encryptedSecret: "local-service-fixture",
        enabledAt: now,
        lastUsedStep: 1,
        version: 1,
      },
    });
});
async function grant() {
  const result = await auth.createOperatorGrant(time);
  const row = await sessions.findOperatorSessionByDevice(
    db,
    createHash("sha256").update(result.deviceCode).digest("hex"),
  );
  ids.push(row!.id);
  return { result, row: row! };
}
async function token() {
  const { result } = await grant();
  await auth.approveOperatorGrant(context(), 1, result.userCode, time);
  const exchange = await auth.exchangeOperatorGrant(result.deviceCode, time);
  if (exchange.status !== "authorized") throw Error("Expected authorized exchange");
  return exchange.accessToken;
}

function history(connectionId: string) {
  const e = schema.consoleAuditEvent;
  return db
    .select()
    .from(e)
    .where(sql`${e.details} ->> 'connectionId' = ${connectionId}`)
    .orderBy(e.createdAt, e.id);
}

test("실제 서비스는 비밀 해시만 저장하고 10분 승인·8시간 token으로 연결한다", async () => {
  const { result, row } = await grant();
  expect(row.deviceHash).not.toBe(result.deviceCode);
  expect(row.userCodeHash).toBe(createHash("sha256").update(result.userCode).digest("hex"));
  expect(JSON.stringify(row)).not.toContain(result.userCode);
  expect(Date.parse(result.expiresAt) - time.getTime()).toBe(600000);
  expect(await auth.exchangeOperatorGrant(result.deviceCode, time)).toEqual({ status: "pending" });
  expect(await history(row.id)).toEqual([]);
  await auth.approveOperatorGrant(context(), 1, result.userCode, time);
  const exchanged = await auth.exchangeOperatorGrant(result.deviceCode, time);
  expect(exchanged.status).toBe("authorized");
  if (exchanged.status !== "authorized") throw Error("Expected authorized exchange");
  expect(Date.parse(exchanged.expiresAt) - time.getTime()).toBe(28800000);
  const stored = await sessions.findOperatorSessionByDevice(
    db,
    createHash("sha256").update(result.deviceCode).digest("hex"),
  );
  expect(stored!.tokenHash).toBe(createHash("sha256").update(exchanged.accessToken).digest("hex"));
  expect(JSON.stringify(stored)).not.toContain(exchanged.accessToken);

  const authorized = await auth.authorizeOperatorToken(exchanged.accessToken, time);
  expect(authorized.accountId).toBe(accountId);
  expect(authorized.context).toMatchObject({ channel: "operator", organizationId: null });
  expect(authorized.context.ability.can("read", "WaveformSource")).toBe(true);
  expect(authorized.context.ability.can("register", "WaveformSource")).toBe(true);
  expect(authorized.context.ability.can("manage", "all")).toBe(false);
  expect(authorized.context.ability.can("analyze", "WaveformSource")).toBe(false);
  expect(authorized.context.ability.can("read", "HomeCarousel")).toBe(false);
  await expect(auth.exchangeOperatorGrant(result.deviceCode, time)).rejects.toMatchObject({
    code: "UNAUTHENTICATED",
  });
  await expect(
    auth.authorizeOperatorToken(exchanged.accessToken, new Date(exchanged.expiresAt)),
  ).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  await auth.revokeOperatorToken(exchanged.accessToken, time);
  await expect(auth.authorizeOperatorToken(exchanged.accessToken, time)).rejects.toMatchObject({
    code: "UNAUTHENTICATED",
  });
  await db.delete(schema.operatorSession).where(eq(schema.operatorSession.id, row.id));
  const entries = await history(row.id);
  expect(entries.map(({ action, channel }) => [action, channel])).toEqual([
    [auditAction.operatorApproved, "console"],
    [auditAction.operatorExchanged, "operator"],
    [auditAction.operatorReleased, "operator"],
  ]);
  for (const entry of entries) {
    expect(entry).toMatchObject({
      organizationId: null,
      actorId: accountId,
      operatorUid: null,
      outcome: "success",
    });
    expect(entry.details).toEqual({ connectionId: row.id });
  }
  const serialized = JSON.stringify(entries);
  for (const value of [
    result.userCode,
    result.deviceCode,
    exchanged.accessToken,
    row.deviceHash,
    row.userCodeHash,
    stored!.tokenHash!,
  ])
    expect(serialized).not.toContain(value);
});

test("동시에 같은 연결을 승인·교환·해제하면 상태별 한 요청만 성공하고 감사도 한 번만 남는다", async () => {
  const { result, row } = await grant();
  async function race<T>(call: () => Promise<T>) {
    const results = await Promise.allSettled([call(), call()]);
    const winner = results.find((r) => r.status === "fulfilled");
    expect(results.find((r) => r.status === "rejected")).toMatchObject({
      reason: { code: "UNAUTHENTICATED" },
    });
    if (winner?.status !== "fulfilled") throw new Error("Expected one successful transition");
    return winner.value;
  }
  await race(() => auth.approveOperatorGrant(context(), 1, result.userCode, time));
  const exchange = await race(() => auth.exchangeOperatorGrant(result.deviceCode, time));
  if (exchange.status !== "authorized") throw new Error("Expected authorized exchange");
  await race(() => auth.revokeOperatorToken(exchange.accessToken, time));
  expect((await history(row.id)).map((e) => e.action)).toEqual([
    auditAction.operatorApproved,
    auditAction.operatorExchanged,
    auditAction.operatorReleased,
  ]);
});

test("승인 도중 호스트가 먼저 계정을 잠그고 MFA를 회수하면 옛 증명으로 승인한 이력이 남지 않는다", async () => {
  const { row, result } = await grant();
  const lock = sessions.lockOperatorAccount;
  const concurrent = vi
    .spyOn(sessions, "lockOperatorAccount")
    .mockImplementationOnce(async (tx, id) => {
      await db.transaction(async (host) => {
        await lock(host, id);
        await host
          .update(schema.adminMfa)
          .set({ version: 2 })
          .where(eq(schema.adminMfa.accountId, id));
      });
      return lock(tx, id);
    });
  try {
    await expect(
      auth.approveOperatorGrant(context(), 1, result.userCode, time),
    ).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    expect(concurrent).toHaveBeenCalledOnce();
    expect(await auth.exchangeOperatorGrant(result.deviceCode, time)).toEqual({
      status: "pending",
    });
    expect(await history(row.id)).toEqual([]);
  } finally {
    concurrent.mockRestore();
  }
});

test("감사 저장이 실패한 승인·교환·해제는 상태를 되돌려 같은 증명을 다시 사용할 수 있다", async () => {
  const { result, row } = await grant();
  const approve = () => auth.approveOperatorGrant(context(), 1, result.userCode, time);
  const exchange = () => auth.exchangeOperatorGrant(result.deviceCode, time);
  const failure = new Error("audit failed");
  const write = vi.spyOn(audit, "insertConsoleAudit");
  try {
    write.mockRejectedValueOnce(failure);
    await expect(approve()).rejects.toBe(failure);
    expect(await exchange()).toEqual({ status: "pending" });
    expect(await history(row.id)).toHaveLength(0);
    await approve();
    write.mockRejectedValueOnce(failure);
    await expect(exchange()).rejects.toBe(failure);
    expect(await history(row.id)).toHaveLength(1);
    const authorized = await exchange();
    if (authorized.status !== "authorized") throw new Error("Expected authorized exchange");
    write.mockRejectedValueOnce(failure);
    await expect(auth.revokeOperatorToken(authorized.accessToken, time)).rejects.toBe(failure);
    expect(await history(row.id)).toHaveLength(2);
    await auth.revokeOperatorToken(authorized.accessToken, time);
    expect(await history(row.id)).toHaveLength(3);
  } finally {
    write.mockRestore();
  }
});
test("Auth.js에서 접수한 승인·교환·bearer를 Better Auth에서 재사용하지 않는다", async () => {
  const organizationId = createEntityId();
  const { result, row } = await grant();
  await expect(
    auth.approveOperatorGrant({ ...context(), organizationId }, 1, result.userCode, time),
  ).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  expect(await history(row.id)).toEqual([]);
  await expect(
    auth.exchangeOperatorGrant(result.deviceCode, time, organizationId),
  ).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  await auth.approveOperatorGrant(context(), 1, result.userCode, time);
  await expect(
    auth.exchangeOperatorGrant(result.deviceCode, time, organizationId),
  ).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  const bearer = await token();
  await expect(auth.authorizeOperatorToken(bearer, time, organizationId)).rejects.toMatchObject({
    code: "UNAUTHENTICATED",
  });
  await db.transaction((tx) => sessions.revokeOperatorConnections(tx, { accountId }));
  await expect(auth.authorizeOperatorToken(bearer, time)).rejects.toMatchObject({
    code: "UNAUTHENTICATED",
  });
  await expect(auth.exchangeOperatorGrant(result.deviceCode, time)).rejects.toMatchObject({
    code: "UNAUTHENTICATED",
  });
});
test("비관리자·없는 브라우저 증명·회수된 MFA 증명으로 연결을 승인하지 않는다", async () => {
  const { result } = await grant();
  await expect(
    auth.approveOperatorGrant(context("USER"), 1, result.userCode, time),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(
    auth.approveOperatorGrant(context(), 2, result.userCode, time),
  ).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  await expect(
    auth.approveOperatorGrant(
      { user: null, ability: buildAbility({ accountId: null, role: null }) },
      1,
      result.userCode,
      time,
    ),
  ).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
});
test("발급 후 MFA version·권한·계정 상태·MFA 활성 변경은 다음 요청부터 거절한다", async () => {
  const accessToken = await token();
  await db
    .update(schema.adminMfa)
    .set({ version: 2 })
    .where(eq(schema.adminMfa.accountId, accountId));
  await expect(auth.authorizeOperatorToken(accessToken, time)).rejects.toMatchObject({
    code: "UNAUTHENTICATED",
  });
  await db
    .update(schema.adminMfa)
    .set({ version: 1 })
    .where(eq(schema.adminMfa.accountId, accountId));
  for (const fields of [
    { role: "USER" as const },
    { role: "ADMIN" as const, status: "SUSPENDED" as const },
  ]) {
    await db.update(schema.account).set(fields).where(eq(schema.account.id, accountId));
    await expect(auth.authorizeOperatorToken(accessToken, time)).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });
  }
  await db
    .update(schema.account)
    .set({ role: "ADMIN", status: "ACTIVE" })
    .where(eq(schema.account.id, accountId));
  await db
    .update(schema.adminMfa)
    .set({ enabledAt: null, lastUsedStep: null })
    .where(eq(schema.adminMfa.accountId, accountId));
  await expect(auth.authorizeOperatorToken(accessToken, time)).rejects.toMatchObject({
    code: "UNAUTHENTICATED",
  });
});
test("승인 뒤 MFA를 회수했거나 grant가 만료되면 token을 교환하지 않는다", async () => {
  const { result } = await grant();
  await auth.approveOperatorGrant(context(), 1, result.userCode, time);
  await db
    .update(schema.adminMfa)
    .set({ version: 2 })
    .where(eq(schema.adminMfa.accountId, accountId));
  await expect(auth.exchangeOperatorGrant(result.deviceCode, time)).rejects.toMatchObject({
    code: "UNAUTHENTICATED",
  });
  await expect(
    auth.exchangeOperatorGrant(result.deviceCode, new Date(result.expiresAt)),
  ).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
});

test("MFA 초기화는 미교환 승인과 유효한 토큰만 회수하고 감사 실패 시 기존 버전을 유지한다", async () => {
  const base = Date.now();
  const instant = (offset: number) => new Date(base + offset).toISOString();
  const create = async (ttl: number) => {
    const row = await sessions.insertOperatorSession(db, {
      deviceHash: hash(),
      userCodeHash: hash(),
      createdAt: instant(-600000),
      expiresAt: instant(ttl),
    });
    ids.push(row.id);
    await sessions.approveOperatorSession(
      db,
      row.userCodeHash,
      { accountId, mfaVersion: 1 },
      instant(-500000),
    );
    return row;
  };
  const live = await create(300000);
  const expired = await create(-100000);
  const released = await create(300000);
  const exchanged = await create(-100000);
  for (const row of [released, exchanged]) {
    const tokenHash = hash();
    await sessions.exchangeOperatorSession(
      db,
      row.deviceHash,
      { tokenHash, tokenExpiresAt: instant(3600000) },
      instant(-200000),
    );
    if (row === released) await sessions.revokeOperatorSession(db, tokenHash, instant(-50000));
  }
  const failure = vi
    .spyOn(audit, "insertConsoleAudit")
    .mockRejectedValueOnce(new Error("audit failed"));
  try {
    await expect(resetConsoleMfa(accountId, 1)).rejects.toThrow("audit failed");
  } finally {
    failure.mockRestore();
  }
  await resetConsoleMfa(accountId, 1);
  for (const row of [expired, released]) expect(await history(row.id)).toEqual([]);
  for (const row of [live, exchanged])
    expect(await history(row.id)).toMatchObject([
      {
        action: auditAction.operatorRevoked,
        channel: "host",
        organizationId: null,
        operatorUid: process.getuid?.(),
        details: { approvedBy: accountId, reason: "mfaReset", connectionId: row.id },
      },
    ]);
});

test("연결 코드 충돌만 재할당 대상으로 분류하고 다른 SQL 제약 오류는 보존한다", async () => {
  const row = await pending();
  const input = { createdAt: now, expiresAt: row.expiresAt };
  for (const keys of [
    { deviceHash: row.deviceHash, userCodeHash: hash() },
    { deviceHash: hash(), userCodeHash: row.userCodeHash },
  ]) {
    await expect(sessions.insertOperatorSession(db, { ...input, ...keys })).rejects.toBeInstanceOf(
      sessions.OperatorSessionConflictError,
    );
  }
  await expect(
    sessions.insertOperatorSession(db, { ...input, deviceHash: "invalid", userCodeHash: hash() }),
  ).rejects.toMatchObject({ cause: { code: "23514" } });
});
