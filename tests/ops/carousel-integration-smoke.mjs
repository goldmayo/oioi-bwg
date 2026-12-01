import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import postgres from "postgres";
import { enrollConsoleFixture, fixtureKey, loginConsole } from "./console-mfa-smoke.mjs";
import { assertHomeCarousel } from "./home-carousel-smoke.mjs";

for (const key of ["DATABASE_URL", "M7_TEST_POSTGRES_VERIFICATION_URL"]) {
  const url = new URL(process.env[key]);
  assert.ok(["127.0.0.1", "localhost"].includes(url.hostname));
  assert.match(url.pathname, /^\/oioi_m7_test_[a-z0-9_]+$/);
}
const sql = postgres(process.env.M7_TEST_POSTGRES_VERIFICATION_URL, { max: 1 });
const { v7: uuidv7 } = createRequire(
  new URL("../../packages/server/package.json", import.meta.url),
)("uuid");
const artifacts =
  process.env.P04_ARTIFACT_DIR ?? fs.mkdtempSync(path.join(os.tmpdir(), "oioi-carousel-"));
fs.mkdirSync(artifacts, { recursive: true });
const children = [];
let browser;
async function start(app, port) {
  const origin = `http://127.0.0.1:${port}`;
  const log = fs.openSync(path.join(artifacts, `${app}.log`), "w");
  const child = spawn(process.execPath, [`apps/${app}/.next/standalone/apps/${app}/server.js`], {
    env: {
      PATH: process.env.PATH,
      NODE_ENV: "production",
      NEXT_PUBLIC_APP_ENV: "local",
      HOSTNAME: "127.0.0.1",
      PORT: String(port),
      DATABASE_URL: process.env.DATABASE_URL,
      ASSETS_PUBLIC_BASE_URL: "https://assets.carousel.example.test",
      ...(app === "console"
        ? {
            CONSOLE_ORIGIN: origin,
            CONSOLE_AUTH_SECRET: "p04-console-private-browser-fixture-secret",
            CONSOLE_MFA_ENCRYPTION_KEY: fixtureKey,
            CONSOLE_MFA_ENROLLMENT_ENABLED: "false",
          }
        : {}),
    },
    stdio: ["ignore", log, log],
  });
  fs.closeSync(log);
  children.push(child);
  for (let attempt = 0; attempt < 100; attempt++) {
    assert.equal(child.exitCode, null, `${app} exited before readiness`);
    try {
      if ((await fetch(`${origin}/healthz`, { signal: AbortSignal.timeout(500) })).ok)
        return origin;
    } catch {
      /* 시작 대기 */
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`${app} startup timeout`);
}
try {
  const [account] =
    await sql`insert into account(id, role, status) values (${uuidv7()}, 'ADMIN', 'ACTIVE') returning id`;
  await sql`insert into profile(account_id, nickname) values (${account.id}, '캐러셀 검증 관리자')`;
  await sql`insert into password_credential(account_id, email, password_hash, email_verified_at, password_changed_at)
    values (${account.id}, 'admin@p04.example.test', '$argon2id$v=19$m=19456,p=1,t=2$cDA0LWJyb3dzZXItZml4dHVyZS1zYWx0$B2TTF8IxGl6mwC9jStRh3/z88pnDsCMwg9Ft8nslGpY', now(), now())`;
  await enrollConsoleFixture();
  const origins = { web: await start("web", 3200), console: await start("console", 3201) };
  browser = await chromium.launch();
  const context = await browser.newContext({ reducedMotion: "reduce" });
  await loginConsole(context, origins.console, sql);
  await assertHomeCarousel(browser, origins, context, sql, artifacts);
  await context.close();
} catch (error) {
  if (browser?.isConnected())
    for (const [i, context] of browser.contexts().entries())
      for (const [j, page] of context.pages().entries()) {
        await page
          .screenshot({ path: path.join(artifacts, `failure-${i}-${j}.png`), fullPage: true })
          .catch(() => {});
      }
  throw error;
} finally {
  await browser?.close();
  for (const child of children) {
    if (child.exitCode !== null || child.signalCode !== null) continue;
    const exited = once(child, "exit");
    child.kill("SIGTERM");
    const timeout = setTimeout(() => child.kill("SIGKILL"), 5000);
    await exited;
    clearTimeout(timeout);
  }
  await sql.end();
  console.log(
    `Home carousel smoke artifacts: ${artifacts}; native image decoder: ${process.platform}/${process.arch}`,
  );
}
