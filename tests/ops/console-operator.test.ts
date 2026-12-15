import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { expect, test } from "vitest";

test.each(["operator", "recipient"])(
  "host %s guards reject unsafe requests without contacting a VM",
  (name) => {
    const result = spawnSync("python3", ["-I", "-B", `tests/ops/console-${name}-fixture.py`], {
      encoding: "utf8",
    });
    expect(result.status, result.stderr).toBe(0);
  },
);

function buildOperator() {
  const build = spawnSync(process.execPath, ["scripts/build-console-operator.mjs"], {
    encoding: "utf8",
  });
  expect(build.status, build.stderr).toBe(0);
  const code = readFileSync(".local/console-operator/console-operator.cjs");
  expect(code.length).toBeLessThanOrEqual(8_000_000);
  const manifest = JSON.parse(readFileSync(".local/console-operator/provenance.json", "utf8"));
  const hashFile = (file: string) => createHash("sha256").update(readFileSync(file)).digest("hex");
  expect(manifest.bundleSha256).toBe(hashFile(".local/console-operator/console-operator.cjs"));
  for (const file of [
    "deploy-release.sh",
    "paired-release.py",
    "materialize-runtime-env.py",
    "console-operator.py",
    "console-recipient.py",
  ]) {
    const path = "ops/oci/" + file;
    expect(manifest.hostHashes[path]).toBe(hashFile(path));
  }
  const journal = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8"));
  expect(manifest.migrations).toEqual(
    journal.entries.map(({ when, tag }: { when: number; tag: string }) => ({
      created_at: when,
      hash: hashFile("drizzle/" + tag + ".sql"),
    })),
  );
  return code;
}

test("standalone worker loads through the host protocol and rejects untrusted targets", () => {
  const code = buildOperator();
  const loader = spawnSync(
    "python3",
    [
      "-I",
      "-B",
      "-c",
      "import runpy; print(runpy.run_path('ops/oci/console-operator.py')['LOADER'])",
    ],
    { encoding: "utf8" },
  );
  expect(loader.status, loader.stderr).toBe(0);
  const request = {
    scope: "oci-console",
    serverStartedAt: "1234567890.000000",
    args: [
      "mfa-reset",
      "--account-id",
      "019a0170-0000-7000-8000-000000000001",
      "--expected-version",
      "3",
      "--apply",
    ],
  };
  const invalidAccess = {
    scope: "oci-console-access",
    serverStartedAt: request.serverStartedAt,
    access: { operatorUid: 0, targetKey: "never-output" },
  };
  // 로컬 CPU용 Argon2로 컨테이너의 모듈 경로만 대체한다. 잘못된 입력은 연결 전에 거부한다.
  const localLoader = loader.stdout.replace(
    "'/app/node_modules/.pnpm/node_modules'",
    JSON.stringify(resolve("packages/server/node_modules")),
  );
  const target = "postgresql://oioi_app:never-output@postgres/oioibawige";
  for (const [input, url, expected] of [
    [invalidAccess, target, "INVALID_REQUEST"],
    [{ ...invalidAccess, args: request.args }, target, "INVALID_REQUEST"],
    [
      invalidAccess,
      "postgresql://oioi_app:never-output@remote.example/oioibawige",
      "DATABASE_TARGET_REJECTED",
    ],
    [{ ...request, scope: "local-compose" }, "", "INVALID_REQUEST"],
    [
      request,
      "postgresql://oioi_app:never-output@remote.example/oioibawige",
      "DATABASE_TARGET_REJECTED",
    ],
    [request, "postgresql://postgres:never-output@postgres/oioibawige", "DATABASE_TARGET_REJECTED"],
    [{ ...request, args: request.args.slice(0, -1) }, "", "INVALID_REQUEST"],
  ] as const) {
    const result = spawnSync(process.execPath, ["--input-type=commonjs", "-e", localLoader], {
      input: Buffer.concat([
        Buffer.from(code.length.toString(16).padStart(8, "0")),
        code,
        Buffer.from(JSON.stringify(input)),
      ]),
      env: {
        PATH: process.env.PATH,
        DATABASE_URL: url,
        CONSOLE_AUTH_MODE: "disabled",
        CONSOLE_MFA_ENROLLMENT_ENABLED: "false",
      },
      encoding: "utf8",
    });
    expect(result.status, result.stderr).toBe(1);
    expect(JSON.parse(result.stdout)).toEqual({ success: false, code: expected });
    expect(result.stdout + result.stderr).not.toContain("never-output");
  }
});
