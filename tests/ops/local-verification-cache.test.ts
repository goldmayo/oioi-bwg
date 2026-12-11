import { execFileSync, spawn, spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test } from "vitest";

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "verify-reuse-"));
  const environment = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => !key.startsWith("GIT_") && !["CI", "GITHUB_ACTIONS"].includes(key),
    ),
  );
  const git = (...args: string[]) =>
    execFileSync("git", args, {
      cwd: root,
      env: environment,
      encoding: "utf8",
      stdio: "pipe",
    }).trim();
  git("init", "-q");
  writeFileSync(join(root, ".gitignore"), ".env*\nnode_modules/\n");
  mkdirSync(join(root, "scripts"));
  mkdirSync(join(root, "apps/console/src"), { recursive: true });
  for (const file of ["verify-local.mjs", "local-verification-cache.mjs"])
    copyFileSync(new URL(`../../scripts/${file}`, import.meta.url), join(root, "scripts", file));
  const source = join(root, "apps/console/src/page.ts");
  writeFileSync(source, "export const value = 1;");
  const commit = () => {
    git("add", ".");
    git(
      "-c",
      "core.hooksPath=/dev/null",
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@example.invalid",
      "commit",
      "-qm",
      "fixture",
    );
  };
  commit();
  environment.VERIFY_BASE = git("rev-parse", "HEAD");
  const bin = join(root, ".git/bin");
  mkdirSync(bin);
  writeFileSync(
    join(bin, "pnpm"),
    `#!/bin/sh
case "$*" in
  --version) echo 10.15.1 ;;
  "exec turbo ls"*) echo '{"packages":{"items":[{"name":"@oioi-bwg/console","path":"apps/console"}]}}' ;;
  *) echo check >> .git/checks; if test -n "$MUTATE_INPUT"; then echo '// changed during verification' >> apps/console/src/page.ts; fi; sleep 0.05; exit "\${FAIL_CHECK:-0}" ;;
esac
`,
    { mode: 0o755 },
  );
  environment.PATH = `${bin}:${environment.PATH}`;
  writeFileSync(source, "export const value = 2;");
  const options = (extra = {}) => ({
    cwd: root,
    env: { ...environment, ...extra },
    encoding: "utf8" as const,
  });
  const args = [join(root, "scripts/verify-local.mjs")];
  const run = (extra = {}, flags: string[] = []) =>
    spawnSync(process.execPath, [...args, ...flags], options(extra));
  const count = () => readFileSync(join(root, ".git/checks"), "utf8").trim().split("\n").length;
  return { root, source, environment, git, commit, options, args, run, count };
}

test("동일 입력은 커밋·hook·다른 프로세스에서 재사용하며 입력·실패·손상·CI는 다시 검사한다", () => {
  const f = fixture();
  try {
    const success = (extra = {}, flags: string[] = []) => {
      const result = f.run(extra, flags);
      expect(result.status, result.stderr).toBe(0);
      return result.stdout;
    };
    const reruns = (extra = {}, flags: string[] = []) => {
      const before = f.count();
      success(extra, flags);
      expect(f.count()).toBeGreaterThan(before);
    };
    success();
    const checked = f.count();
    f.commit();
    expect(
      success(
        {
          GIT_DIR: "/invalid/hook",
          PATH: `${f.root}/.husky/_:${f.git("--exec-path")}:${f.environment.PATH}:${f.environment.PATH}`,
          WSL_INTEROP: "/run/WSL/another-session_interop",
          npm_lifecycle_event: "verify",
          npm_lifecycle_script: "node scripts/verify-local.mjs",
          CODEX_THREAD_ID: "another-session",
        },
        ["--reuse"],
      ),
    ).toContain("재사용");
    expect(f.count()).toBe(checked);
    reruns({}, ["--force"]);
    writeFileSync(f.source, "export const value = 3;");
    reruns();
    const added = join(f.root, "apps/console/src/new.ts");
    writeFileSync(added, "export const next = 1;");
    reruns();
    unlinkSync(added);
    reruns();
    writeFileSync(join(f.root, ".env.local"), "TEST_SECRET=changed");
    reruns();
    mkdirSync(join(f.root, "node_modules"));
    writeFileSync(join(f.root, "node_modules/.modules.yaml"), "layoutVersion: 1");
    reruns();
    reruns({ NODE_OPTIONS: "--no-warnings" });
    reruns({ VERIFY_BASE: "HEAD" });
    const receipt = join(f.root, ".git/local-verification.json");
    writeFileSync(receipt, "invalid JSON");
    reruns();
    expect(f.run({ FAIL_CHECK: "1" }).status).toBe(1);
    expect(f.run({ FAIL_CHECK: "1" }).status).toBe(1);
    reruns();
    const stored = readFileSync(receipt, "utf8");
    reruns({ CI: "true" });
    expect(readFileSync(receipt, "utf8")).toBe(stored);
    expect(stored).not.toContain("TEST_SECRET");
    const before = f.count();
    success({}, ["--dry-run"]);
    expect(f.count()).toBe(before);
    expect(readFileSync(receipt, "utf8")).toBe(stored);
    expect(f.run({ MUTATE_INPUT: "1" }).status).toBe(1);
    reruns();
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});

test("같은 worktree의 동시 세션은 첫 성공을 기다려 재사용한다", async () => {
  const f = fixture();
  try {
    const run = () =>
      new Promise<string>((resolve, reject) => {
        const child = spawn(process.execPath, f.args, f.options());
        let output = "";
        child.stdout.on("data", (data) => {
          output += data;
        });
        child.stderr.on("data", (data) => {
          output += data;
        });
        child.on("error", reject);
        child.on("exit", (code) => (code === 0 ? resolve(output) : reject(new Error(output))));
      });
    const output = await Promise.all([run(), run()]);
    expect(output.filter((value) => value.includes("재사용"))).toHaveLength(1);
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});
