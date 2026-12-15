import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { readMigrationFiles } from "drizzle-orm/migrator";
import { build } from "esbuild";

const directory = path.resolve(".local/console-operator");
fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
const output = await build({
  entryPoints: ["scripts/console-mfa-oci-worker.ts"],
  bundle: true,
  write: false,
  platform: "node",
  target: "node22",
  format: "cjs",
  // 컨테이너에 포함된 동일 아키텍처의 네이티브 모듈을 사용한다.
  external: ["argon2"],
  conditions: ["react-server"],
  metafile: true,
});
const code = output.outputFiles[0].contents;
fs.writeFileSync(path.join(directory, "console-operator.cjs"), code, { mode: 0o600 });
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const hashes = (files) =>
  Object.fromEntries(files.map((file) => [file, sha256(fs.readFileSync(file))]));
const sourceHashes = hashes(
  Object.keys(output.metafile.inputs).filter((file) => !file.includes("node_modules/")),
);
// 배포 도구와 개인 운영자의 설치 범위는 분리한다. 이 목록은 승인 전 원본 대조에만 쓴다.
const hostHashes = hashes([
  "ops/oci/deploy-release.sh",
  "ops/oci/paired-release.py",
  "ops/oci/materialize-runtime-env.py",
  "ops/oci/console-operator.py",
  "ops/oci/console-recipient.py",
]);
const migrations = readMigrationFiles({ migrationsFolder: "drizzle" }).map(
  ({ folderMillis, hash }) => ({ created_at: folderMillis, hash }),
);
fs.writeFileSync(
  path.join(directory, "provenance.json"),
  JSON.stringify({ bundleSha256: sha256(code), sourceHashes, hostHashes, migrations }, null, 2),
  { mode: 0o600 },
);
console.log("Console operator bundle prepared; no host installation or mutation.");
