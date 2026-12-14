import { randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { generateSync } from "otplib";
import { afterAll, expect, test } from "vitest";

import { encryptAdminMfaSecret } from "@oioi-bwg/server/auth/admin-mfa-crypto";
import { generateAdminMfaSecret } from "@oioi-bwg/server/auth/admin-mfa-totp";
import { getDatabase } from "@oioi-bwg/server/db";
import { createEntityId } from "@oioi-bwg/server/db/entity-id";
import { account, adminMfa, consoleAuthSchema as auth } from "@oioi-bwg/server/db/schema";
import { bootstrapConsoleAdminCredential } from "@oioi-bwg/server/services/console-admin-bootstrap-service";
import { beginAdminEnrollment } from "@oioi-bwg/server/services/console-admin-enrollment";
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
mkdirSync(".local", { recursive: true, mode: 0o700 });
const dir = mkdtempSync(path.resolve(".local/first-super-"));
afterAll(async () => {
  await db.$client.end();
  rmSync(dir, { recursive: true, force: true });
});

function file(name: string, data: unknown) {
  const target = path.join(dir, name);
  writeFileSync(target, JSON.stringify(data), { mode: 0o600 });
  return target;
}

test("최초 슈퍼 등록은 보호된 터미널에서만 승인하고 링크는 새 로컬 파일 한 곳에 저장한다", async () => {
  const id = createEntityId();
  const email = id + "@example.invalid",
    recipient = createEntityId() + "@example.invalid";
  const password = randomBytes(10).toString("hex") + "Aa!";
  const mfaKey = randomBytes(32),
    secret = randomBytes(32).toString("hex"),
    seed = generateAdminMfaSecret();
  const organizationId = createEntityId(),
    baseURL = "http://127.0.0.1:3001";
  await db.insert(account).values({ id, role: "ADMIN", status: "ACTIVE" });
  await bootstrapConsoleAdminCredential(id, null, email, password);
  await db.insert(adminMfa).values({
    accountId: id,
    encryptedSecret: encryptAdminMfaSecret(id, seed, mfaKey),
    enabledAt: new Date().toISOString(),
    lastUsedStep: 1,
  });
  const [row] =
    await db.$client`select extract(epoch from pg_postmaster_start_time())::text as started`;
  const config = file("config", {
    scope: "local-compose",
    operatorUid: process.getuid!(),
    databaseUrl: url.toString(),
    serverStartedAt: row!.started,
  });
  const keys = file("keys", {
    CONSOLE_ORIGIN: baseURL,
    CONSOLE_LOCAL_BETTER_AUTH_ORGANIZATION_ID: organizationId,
    CONSOLE_LOCAL_BETTER_AUTH_SECRET: secret,
    CONSOLE_MFA_ENCRYPTION_KEY: mfaKey.toString("base64"),
  });
  const reason = file("reason", "approved-first-super");
  const output = path.join(dir, "link");
  const args = [
    process.execPath,
    "--conditions=react-server",
    "--import",
    "tsx",
    "scripts/console-first-super.ts",
    "--config",
    config,
    "--reason-file",
    reason,
    "--keys",
    keys,
    "--link-file",
    output,
    "--local-compose",
  ];
  expect((await runInTerminal(args, [])).exit).not.toBe(0);
  args.push("--apply");
  symlinkSync(reason, output);
  expect((await runInTerminal(args, [])).exit).not.toBe(0);
  expect(readFileSync(reason, "utf8")).toBe(JSON.stringify("approved-first-super"));
  unlinkSync(output);
  const attempt = (otp: string) =>
    runInTerminal(args, [
      ["Recipient email (hidden): ", recipient],
      ["Confirm recipient (hidden): ", recipient],
      ["Console email (hidden): ", email],
      ["Console password (hidden): ", password],
      ["Console TOTP (hidden): ", otp],
    ]);
  const failure = await attempt("invalid");
  expect(failure.exit).not.toBe(0);
  expect(existsSync(output)).toBe(false);
  expect(await db.$count(auth.organization, eq(auth.organization.id, organizationId))).toBe(0);
  const code = generateSync({ secret: seed });
  const success = await attempt(code);
  expect(success.exit).toBe(0);
  expect(success.output.includes('"delivery":"local-file"')).toBe(true);
  expect(statSync(output).mode & 0o7777).toBe(0o600);
  const link = new URL(readFileSync(output, "utf8").trim());
  expect(link.origin + link.pathname + link.search).toBe(baseURL + "/admin-invite");
  const token = new URLSearchParams(link.hash.slice(1)).get("token")!;
  expect(Boolean(token)).toBe(true);
  const result = await beginAdminEnrollment({ organizationId, secret, mfaKey, baseURL }, token);
  expect(Boolean(result.secret)).toBe(true);
  expect(await db.$count(auth.user, eq(auth.user.email, recipient))).toBe(0);
  const retry = await runInTerminal(args, []);
  expect(retry.exit).not.toBe(0);
  expect(readFileSync(output, "utf8").trim() === link.href).toBe(true);
  for (const value of [
    token,
    recipient,
    email,
    seed,
    password,
    secret,
    code,
    url.password,
    mfaKey.toString("base64"),
    "approved-first-super",
  ])
    expect((success.output + failure.output + retry.output).includes(value)).toBe(false);
}, 60000);
