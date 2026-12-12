import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  lstatSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { delimiter, resolve } from "node:path";
import { setTimeout } from "node:timers/promises";

// Hook/pnpm wrappers change these values without changing the commands' inputs.
const wrapperEnvironment =
  /^(?:GIT_.*|_|SHLVL|PWD|OLDPWD|INIT_CWD|TERM|COLORTERM|FORCE_COLOR|NO_COLOR|npm_lifecycle_event|npm_lifecycle_script|npm_command|npm_config_argv|CODEX_THREAD_ID|CODEX_SESSION_ID|WSL_INTEROP)$/;

export function verificationEnvironment(environment, root) {
  const result = Object.fromEntries(
    Object.entries(environment).filter(([key]) => !key.startsWith("GIT_")),
  );
  // Git adds its helper directory, and Husky adds its own scripts plus a duplicate bin path.
  const gitHelpers = resolve(
    root,
    execFileSync("git", ["--exec-path"], {
      cwd: root,
      env: result,
      encoding: "utf8",
    }).trim(),
  );
  result.PATH = [
    ...new Set((result.PATH ?? "").split(delimiter).map((part) => resolve(root, part))),
  ]
    .filter((part) => part !== resolve(root, ".husky/_") && part !== gitHelpers)
    .join(delimiter);
  return result;
}

export function verificationFingerprint({
  root,
  git,
  environment,
  plan,
  base,
  reference,
  pnpmVersion,
}) {
  const hash = createHash("sha256");
  const add = (value) => hash.update(JSON.stringify(value) + "\n");
  add({
    version: 1,
    base,
    reference: git("rev-parse", reference).trim(),
    plan,
    pnpmVersion,
    node: process.version,
    platform: process.platform,
    arch: process.arch,
  });
  add(
    Object.entries(environment)
      .filter(([key]) => !wrapperEnvironment.test(key))
      .sort(([a], [b]) => a.localeCompare(b)),
  );
  const files = new Set(
    git("ls-files", "--cached", "--others", "--exclude-standard", "-z").split("\0").filter(Boolean),
  );
  for (const directory of [
    "",
    ...["apps", "packages", "tools"].flatMap((parent) =>
      existsSync(resolve(root, parent))
        ? readdirSync(resolve(root, parent), { withFileTypes: true })
            .filter((entry) => entry.isDirectory())
            .map((entry) => `${parent}/${entry.name}`)
        : [],
    ),
  ]) {
    for (const entry of readdirSync(resolve(root, directory)))
      if (entry.startsWith(".env")) files.add(`${directory ? directory + "/" : ""}${entry}`);
  }
  files.add("node_modules/.modules.yaml");
  files.add("node_modules/.pnpm/lock.yaml");
  for (const tool of ["turbo", "tsc", "oxlint", "oxfmt", "vitest", "tsx"])
    files.add(`node_modules/.bin/${tool}`);
  for (const file of [...files].sort()) {
    const filename = resolve(root, file);
    if (!existsSync(filename)) {
      add([file, "missing"]);
      continue;
    }
    const stat = lstatSync(filename);
    // External symlink targets cannot be described by this worktree snapshot.
    if (!stat.isFile()) throw new Error(`검증 재사용 입력을 확인할 수 없습니다: ${file}`);
    add([file, stat.mode, createHash("sha256").update(readFileSync(filename)).digest("hex")]);
  }
  return hash.digest("hex");
}

export async function withVerificationCache(context, run, { force = false } = {}) {
  // CI owns its evidence. It must never accept a developer machine's receipt.
  if (context.environment.CI || context.environment.GITHUB_ACTIONS) {
    run();
    return;
  }
  let before;
  try {
    before = verificationFingerprint(context);
  } catch (error) {
    console.log(`${error.message}; 재사용 없이 검사합니다.`);
  }
  const receipt = resolve(
    context.git("rev-parse", "--absolute-git-dir").trim(),
    "local-verification.json",
  );
  const lock = receipt + ".lock";
  const started = Date.now();
  for (;;) {
    try {
      writeFileSync(lock, String(process.pid), { flag: "wx", mode: 0o600 });
      break;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      try {
        const owner = Number(readFileSync(lock, "utf8"));
        if (Number.isSafeInteger(owner) && owner > 0) {
          try {
            process.kill(owner, 0);
          } catch (ownerError) {
            if (ownerError.code === "ESRCH") {
              rmSync(lock, { force: true });
              continue;
            }
          }
        }
      } catch {
        /* A starting owner may not have written its PID yet. */
      }
      if (Date.now() - started > 60_000)
        throw new Error(
          `다른 로컬 검증의 종료를 기다리다 중단했습니다. 잠금을 확인하세요: ${lock}`,
        );
      await setTimeout(200);
    }
  }
  const temporary = receipt + `.${process.pid}.tmp`;
  try {
    if (before && before !== verificationFingerprint(context))
      throw new Error("검증 대기 중 입력이 바뀌었습니다. 변경을 마친 뒤 다시 검증하세요.");
    if (before && !force) {
      try {
        if (JSON.parse(readFileSync(receipt, "utf8")).fingerprint === before) {
          console.log("동일 입력의 로컬 검증 성공 결과를 재사용합니다 (필수 CI는 별도 실행).");
          return;
        }
      } catch {
        /* Missing/corrupt receipts always cause a real verification. */
      }
    }
    rmSync(receipt, { force: true });
    run();
    if (before) {
      if (before !== verificationFingerprint(context))
        throw new Error("검증 중 입력이 바뀌었습니다. 변경을 마친 뒤 다시 검증하세요.");
      writeFileSync(temporary, JSON.stringify({ fingerprint: before }) + "\n", { mode: 0o600 });
      renameSync(temporary, receipt);
    }
  } finally {
    rmSync(temporary, { force: true });
    rmSync(lock, { force: true });
  }
}
