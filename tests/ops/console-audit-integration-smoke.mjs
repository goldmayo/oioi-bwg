import assert from "node:assert/strict";
import { fork, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import postgres from "postgres";

// --audit-smoke에서 생성한 일회성 DB와 합성 관리자만 사용한다.
const runtime = new URL(process.env.DATABASE_URL);
const verification = new URL(process.env.M7_TEST_POSTGRES_VERIFICATION_URL);
for (const url of [runtime, verification]) {
  assert.ok(["postgres:", "postgresql:"].includes(url.protocol));
  assert.equal(url.hostname, "127.0.0.1");
  assert.match(url.pathname, /^\/oioi_m7_test_[a-z0-9_]+$/);
  assert.equal(url.search, "");
}
assert.equal(runtime.pathname, verification.pathname);
assert.equal(runtime.port, verification.port);
assert.equal(runtime.username, process.env.M9_TEST_RUNTIME_APP_ROLE);
const sql = postgres(verification.href, { max: 1 });
const origin = "http://127.0.0.1:3317";
const audit = "/api/admin/audit";
const screenshots = process.env.OIOI_AUDIT_ARTIFACT_DIR;
let server, browser;

async function prepareSuper() {
  // 기존 가입·전환 fixture를 재사용하고 로그인 자료를 프로세스 인자·로그에 남기지 않는다.
  const child = fork("tests/ops/operator-cutover-fixture.ts", [], {
    execArgv: ["--conditions=react-server", "--import", "tsx"],
    env: { PATH: process.env.PATH, DATABASE_URL: runtime.href, OIOI_OPERATOR_CUTOVER: "1" },
    stdio: ["ignore", "ignore", "ignore", "ipc"],
    timeout: 30_000,
  });
  let data;
  child.once("message", (value) => {
    data = value;
  });
  assert.equal((await once(child, "exit"))[0], 0, "isolated Console fixture failed");
  assert.ok(data);
  return data;
}

async function start(data) {
  server = spawn(process.execPath, ["apps/console/.next/standalone/apps/console/server.js"], {
    env: {
      PATH: process.env.PATH,
      NODE_ENV: "production",
      HOSTNAME: "127.0.0.1",
      PORT: new URL(origin).port,
      DATABASE_URL: runtime.href,
      NEXT_PUBLIC_APP_ENV: "local",
      CONSOLE_ORIGIN: origin,
      CONSOLE_AUTH_SECRET: randomBytes(32).toString("hex"),
      CONSOLE_MFA_ENCRYPTION_KEY: data.mfaKey,
      CONSOLE_AUTH_MODE: "better-auth",
      CONSOLE_BETTER_AUTH_ORGANIZATION_ID: data.organizationId,
      CONSOLE_BETTER_AUTH_SECRET: data.secret,
      CONSOLE_MFA_ENROLLMENT_ENABLED: "false",
    },
    stdio: "ignore",
  });
  for (let attempt = 0; attempt < 160; attempt++) {
    assert.equal(server.exitCode, null, "Console exited before readiness");
    try {
      if ((await fetch(origin + "/healthz", { signal: AbortSignal.timeout(500) })).ok) return;
    } catch {
      // 시작 대기
    }
    await sleep(100);
  }
  throw new Error("Console readiness timeout");
}

async function login(context, data) {
  const { generateSync } = createRequire(
    new URL("../../packages/server/package.json", import.meta.url),
  )("otplib");
  const [mfa] = await sql`select last_used_step from admin_mfa where account_id=${data.accountId}`;
  const deadline = Date.now() + 65_000;
  while (
    Math.floor(Date.now() / 30_000) <= Number(mfa.last_used_step) ||
    Date.now() % 30_000 > 19_000
  ) {
    assert.ok(Date.now() < deadline, "fixture MFA step timeout");
    await sleep(200);
  }
  for (const body of [
    { action: "login", email: data.email, password: data.password },
    { action: "verify", otp: generateSync({ secret: data.seed }) },
  ]) {
    const response = await context.request.post(origin + "/api/admin/access", {
      headers: { Origin: origin },
      data: body,
      maxRedirects: 0,
    });
    assert.equal(response.status(), 204, body.action);
  }
  const role = await context.request.post(origin + "/api/admin/accounts", {
    headers: { Origin: origin },
    data: { action: "createRole", role: "reader", permission: { HomeCarousel: ["read"] } },
  });
  assert.equal(role.status(), 200);
}

async function responses() {
  return sql`select details from console_audit_event where action = 'audit.response' order by created_at, id`;
}

function sessionChanged(page) {
  return page.evaluate(() => {
    const channel = new BroadcastChannel("console-session");
    channel.postMessage("changed");
    channel.close();
  });
}

async function checkLayout(page, name, width) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  assert.equal(await page.evaluate(() => innerWidth), width);
  assert.ok(
    await page
      .locator("main")
      .evaluate(
        (el) =>
          document.documentElement.scrollWidth <= innerWidth &&
          el.scrollWidth <= el.clientWidth + 1,
      ),
    "horizontal overflow: " + name,
  );
  if (screenshots)
    await page.screenshot({ path: path.join(screenshots, name + ".png"), animations: "disabled" });
}

async function inspect(context, data, width, theme) {
  const touch = width === 390;
  const page = await context.newPage();
  const button = (name) => page.getByRole("button", { name, exact: true });
  const requests = [];
  const before = (await responses()).length;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === audit) requests.push(request);
  });
  async function read(trigger, scope, source) {
    const [response] = await Promise.all([
      page.waitForResponse((response) => new URL(response.url()).pathname === audit),
      trigger(),
    ]);
    assert.equal(response.status(), 200);
    assert.match(response.headers()["cache-control"], /no-store/);
    assert.equal(new URL(response.url()).searchParams.get("scope") ?? "all", scope);
    assert.equal(response.request().headers()["x-console-query-source"], source);
    const body = await response.json();
    for (const secret of [data.email, data.password, data.secret, data.seed, data.mfaKey])
      assert.ok(!JSON.stringify(body).includes(secret), "private fields in audit response");
    assert.ok(body.items.some((row) => row.action === "login.succeeded"));
  }
  const name = "audit-" + width + "-" + theme;
  await read(() => page.goto(origin + "/admin-audit"), "all", "direct");
  await page.getByRole("heading", { name: "감사 이력", exact: true }).waitFor();
  await page.locator("html." + theme).waitFor();
  const detail = button("로그인 성공 상세");
  await detail.waitFor();
  if (!touch) await page.getByRole("link", { name: "감사 이력", exact: true }).first().waitFor();
  await checkLayout(page, name, width);
  const access = button("접근");
  await read(() => (touch ? access.tap() : access.press("Enter")), "access", "direct");
  await page.getByRole("button", { name: "접근", exact: true, pressed: true }).waitFor();
  if (touch) await detail.tap();
  else await detail.press("Space");
  await page.getByRole("button", { name: "로그인 성공 상세", expanded: true }).waitFor();
  await checkLayout(page, name + "-detail", width);
  if (touch) await detail.tap();
  else {
    await page.keyboard.press("Escape");
    assert.ok(await detail.evaluate((el) => el === document.activeElement));
  }
  await page.getByRole("button", { name: "로그인 성공 상세", expanded: false }).waitFor();
  assert.equal(requests.length, 2, "opening details must not read the ledger again");
  await read(() => sessionChanged(page), "access", "automatic");
  await detail.waitFor();
  await read(() => button("새로고침").click(), "access", "direct");
  await detail.waitFor();
  const include = page.getByRole("checkbox", { name: "감사 조회 기록 포함" });
  const reads = button("감사 이력 조회 상세");
  assert.equal(await reads.count(), 0);
  await read(() => (touch ? include.tap() : include.press("Space")), "access", "direct");
  await reads.first().waitFor();
  assert.equal(requests.length, 5);
  assert.deepEqual(
    (await responses()).slice(before).map(({ details }) => [details.scope, details.source]),
    [
      ["all", "direct"],
      ["access", "direct"],
      ["access", "automatic"],
      ["access", "direct"],
      ["access", "direct"],
    ],
  );
  console.log(name, "passed");
  return page;
}

async function checkRevocation(page, data) {
  const before = (await responses()).length;
  // 기존 쿠키를 그대로 두고 다음 요청에서 역할을 다시 확인하는지 검증한다.
  const change = await sql`update console_auth_member set role='reader'
    where organization_id=${data.organizationId} and user_id=${data.accountId} and role='super_admin'`;
  assert.equal(change.count, 1);
  await sessionChanged(page);
  await page.getByText("접근 권한이 없습니다.", { exact: true }).waitFor();
  assert.equal(await page.getByRole("button", { name: /상세$/ }).count(), 0);
  assert.equal((await page.request.get(origin + audit)).status(), 403);
  await page.goto(origin + "/admin/home-carousel");
  await page.getByRole("navigation", { name: "관리자 메뉴" }).waitFor();
  assert.equal(await page.getByRole("link", { name: "감사 이력" }).count(), 0);
  await page.goto(origin + "/admin-audit");
  await page.getByText("접근 권한이 없습니다.", { exact: true }).waitFor();
  await sql`delete from console_auth_session where user_id=${data.accountId}`;
  assert.equal((await page.request.get(origin + audit)).status(), 401);
  await page.goto(origin + "/admin-audit");
  await page.waitForURL(origin + "/admin-access");
  assert.equal((await responses()).length, before);
}

try {
  const data = await prepareSuper();
  await start(data);
  if (screenshots) await mkdir(screenshots, { recursive: true });
  browser = await chromium.launch();
  const initial = await browser.newContext();
  assert.equal((await initial.request.get(origin + audit)).status(), 401);
  await login(initial, data);
  assert.equal((await initial.request.head(origin + audit)).status(), 405);
  assert.equal(
    (await initial.request.get(origin + audit + "?scope=admin&scope=all")).status(),
    400,
  );
  assert.equal((await responses()).length, 0);
  const cookies = await initial.cookies();
  await initial.close();
  for (const width of [390, 1440]) {
    for (const theme of ["light", "dark"]) {
      const context = await browser.newContext({
        viewport: { width, height: width === 390 ? 844 : 960 },
        hasTouch: width === 390,
        reducedMotion: "reduce",
        colorScheme: theme,
        storageState: {
          cookies,
          origins: [{ origin, localStorage: [{ name: "theme", value: theme }] }],
        },
      });
      await context.route("**/*", (route) =>
        new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
      );
      const page = await inspect(context, data, width, theme);
      if (width === 1440 && theme === "dark") await checkRevocation(page, data);
      await context.close();
    }
  }
  console.log("Console audit smoke passed: role and session revoked, no duplicate reads");
} finally {
  await browser?.close();
  if (server && server.exitCode === null && server.signalCode === null) {
    const stopped = once(server, "exit");
    server.kill("SIGTERM");
    await stopped;
  }
  await sql.end();
}
