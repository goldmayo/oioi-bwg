import "server-only";

import { createHash, createHmac } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { auditAction } from "../audit/console-actions";
import { decryptAdminMfaSecret } from "../auth/admin-mfa-crypto";
import { verifyAdminMfaTotp } from "../auth/admin-mfa-totp";
import {
  beginPasswordCheck,
  challengeSeconds,
  verifyConsoleTotp,
  type ConsoleLoginConfig,
} from "../auth/console-better-auth";
import { getDatabase, type Transaction } from "../db";
import { createEntityId } from "../db/entity-id";
import { createConsoleSessionReader } from "../auth/console-session-reader";
import { deleteConsoleSession } from "../repositories/console-role-repository";
import { disablePushInstallation } from "../repositories/push-installation-repository";
import { AppError } from "../errors/app-error";
import {
  lockConsoleAuthenticationFacts,
  consumeAdminMfaStep,
} from "../repositories/admin-mfa-repository";
import {
  bindConsoleSession,
  consumeLoginProof,
  findLoginProof,
  readLoginFacts,
  saveLoginProof,
} from "../repositories/console-login-repository";
import { recordAuthLimit } from "./console-access-audit";
import { recordConsoleAudit } from "./console-audit";

export { consoleCookieNames } from "../auth/console-better-auth";

type Facts = NonNullable<Awaited<ReturnType<typeof readLoginFacts>>>;
function deny(): never {
  throw new AppError("UNAUTHENTICATED");
}

// DB·인증 라이브러리 오류에 담긴 SQL 인자나 쿠키를 호출자에게 내보내지 않는다.
function loginFailure(error: unknown): never {
  if (error instanceof AppError && error.code === "UNAUTHENTICATED") deny();
  throw new Error("CONSOLE_LOGIN_FAILED");
}

type BrowserSession = { cookie: string | null; installationId?: string };

function recordLogin(tx: Transaction, accountId: string, organizationId: string | null) {
  return recordConsoleAudit(tx, {
    id: createEntityId(),
    organizationId,
    actor: { channel: "console", accountId },
    action: auditAction.loginSucceeded,
    outcome: "success",
    details: { method: organizationId === null ? "authJs" : "betterAuth" },
  });
}

export function recordAuthJsLogin(accountId: string) {
  return getDatabase()
    .transaction((tx) => recordLogin(tx, accountId, null))
    .catch(loginFailure);
}

async function previousSession(config: ConsoleLoginConfig, browser?: BrowserSession) {
  if (!browser?.cookie) return null;
  const identity = await createConsoleSessionReader(config)(browser.cookie);
  if (!identity) return null;
  return async (tx: Transaction) => {
    await deleteConsoleSession(tx, identity);
    if (browser.installationId)
      await disablePushInstallation(tx, identity.userId, browser.installationId);
  };
}

export async function logoutConsoleAdmin(
  config: ConsoleLoginConfig,
  cookie: string | null,
  installationId?: string,
  pending?: string,
) {
  const release = await previousSession(config, { cookie, installationId }).catch(loginFailure);
  if (!release && !pending) return;
  await getDatabase()
    .transaction(async (tx) => {
      if (pending) {
        const proof = await findLoginProof(tx, identifier(pending));
        if (proof) await consumeLoginProof(tx, proof);
      }
      await release?.(tx);
    })
    .catch(loginFailure);
}

function identifier(challenge: string) {
  return "console-login-" + createHash("sha256").update(challenge).digest("hex");
}

function proofValue(facts: Facts, challenge: string, secret: string) {
  const signature = createHmac("sha256", secret)
    .update(JSON.stringify(["console-login-v1", challenge, facts]))
    .digest("hex");
  return facts.id + "." + signature;
}

async function recheck(tx: Transaction, facts: Facts) {
  await lockConsoleAuthenticationFacts(tx, facts.id);
  const current = await readLoginFacts(tx, facts.organizationId, { id: facts.id }, true);
  if (!isDeepStrictEqual(current, facts)) deny();
}

export function beginConsoleLogin(config: ConsoleLoginConfig, email: string, password: string) {
  return issueChallenge(config, email, password).catch(loginFailure);
}

async function issueChallenge(config: ConsoleLoginConfig, email: string, password: string) {
  const db = getDatabase();
  const normalized = email.trim().toLowerCase();
  const facts = await readLoginFacts(db, config.organizationId, { email: normalized });
  return db.transaction(async (tx) => {
    const challenge = await beginPasswordCheck(
      tx,
      config,
      normalized,
      password,
      facts?.hash ?? null,
    );
    if (!facts) deny();
    await recheck(tx, facts);
    await saveLoginProof(
      tx,
      identifier(challenge.value),
      proofValue(facts, challenge.value, config.secret),
      new Date(Date.now() + challengeSeconds * 1000),
    );
    return challenge.line;
  });
}

export function completeConsoleLogin(
  config: ConsoleLoginConfig,
  challenge: string,
  code: string,
  browser?: BrowserSession,
) {
  return verifyChallenge(config, challenge, code, browser).catch(loginFailure);
}

async function verifyChallenge(
  config: ConsoleLoginConfig,
  challenge: string,
  code: string,
  browser?: BrowserSession,
) {
  if (!/^[A-Za-z0-9.%_~-]{1,512}$/.test(challenge)) deny();
  const db = getDatabase();
  const proof = await findLoginProof(db, identifier(challenge));
  if (!proof) deny();
  const facts = await readLoginFacts(db, config.organizationId, { id: proof.value.split(".")[0]! });
  if (
    !facts?.encryptedSecret ||
    !facts.enabledAt ||
    proofValue(facts, challenge, config.secret) !== proof.value
  )
    deny();
  const { encryptedSecret, enabledAt } = facts;
  const secret = decryptAdminMfaSecret(facts.id, encryptedSecret, config.mfaKey);
  const step = verifyAdminMfaTotp(secret, code, Math.floor(Date.now() / 1000));
  const release = await previousSession(config, browser);
  const result = await db.transaction(async (tx) => {
    await recheck(tx, facts);
    const login = await verifyConsoleTotp(tx, config, challenge, code);
    if (login.status !== "verified") return login;
    if (login.userId !== facts.id || step === null) deny();
    if ((await consumeLoginProof(tx, proof)).length !== 1) deny();
    const consumed = await consumeAdminMfaStep(
      tx,
      {
        accountId: facts.id,
        version: facts.version,
        enabledAt,
        encryptedSecret,
      },
      step,
      new Date().toISOString(),
    );
    if (consumed.length !== 1) deny();
    if (
      (await bindConsoleSession(tx, login.token, facts.id, facts.version, facts.organizationId))
        .length !== 1
    )
      deny();
    await release?.(tx);
    await recordLogin(tx, facts.id, facts.organizationId);
    return { status: login.status, session: login.session };
  });
  // 실패 횟수와 잠금을 먼저 커밋한다. 제한 감사 저장과 인증 거절은 그 뒤에 처리한다.
  if (result.status === "limited") await recordAuthLimit(facts.organizationId, "mfa");
  return result.status === "verified" ? result.session : deny();
}
