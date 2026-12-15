import {
  closeSync,
  fstatSync,
  fsyncSync,
  lstatSync,
  openSync,
  realpathSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import type { parseArgs } from "node:util";

import { entityIdSchema } from "@oioi-bwg/contracts/entity-id";
import { parseAdminMfaKey } from "@oioi-bwg/server/auth/admin-mfa-crypto";
import { getDatabase } from "@oioi-bwg/server/db";
import { z } from "zod";

import { operatorFailure, verifyOperatorDatabaseTarget } from "./console-mfa-execution";
import {
  OperatorError,
  readOperatorConfiguration,
  readProtectedOperatorFile,
  verifyOperatorReason,
} from "./console-mfa-operator-policy";

const settings = z.strictObject({
  CONSOLE_LOCAL_BETTER_AUTH_ORGANIZATION_ID: entityIdSchema,
  CONSOLE_LOCAL_BETTER_AUTH_SECRET: z
    .string()
    .min(32)
    .refine((secret) => secret === secret.trim()),
  CONSOLE_MFA_ENCRYPTION_KEY: z.string(),
  CONSOLE_ORIGIN: z.string(),
});

function readSettings(keys?: string) {
  const env = process.env;
  const data = settings.parse(
    keys
      ? JSON.parse(readProtectedOperatorFile(keys))
      : Object.fromEntries(Object.keys(settings.shape).map((name) => [name, env[name]])),
  );
  const url = new URL(data.CONSOLE_ORIGIN);
  const secret = data.CONSOLE_LOCAL_BETTER_AUTH_SECRET;
  if (
    !["http:", "https:"].includes(url.protocol) ||
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
    ![url.origin, url.origin + "/"].includes(data.CONSOLE_ORIGIN) ||
    url.port === "0" ||
    [env.AUTH_SECRET, env.CONSOLE_AUTH_SECRET, data.CONSOLE_MFA_ENCRYPTION_KEY].includes(secret)
  )
    throw new OperatorError("OPERATOR_CONFIG_REJECTED");
  return {
    baseURL: url.origin,
    organizationId: data.CONSOLE_LOCAL_BETTER_AUTH_ORGANIZATION_ID,
    secret,
    mfaKey: parseAdminMfaKey(data.CONSOLE_MFA_ENCRYPTION_KEY),
  };
}

// 발급 시 이전 링크가 폐기되므로 먼저 덮어쓰기 불가능한 로컬 수신 파일을 확보한다.
function reserveLink(file: string, origin: string, page: "/admin-invite" | "/admin-recover") {
  const path = resolve(file),
    parent = dirname(path),
    root = resolve(".local");
  const uid = process.getuid!();
  const folder = lstatSync(parent);
  const local = lstatSync(root);
  if (
    dirname(parent) !== root ||
    realpathSync(parent) !== parent ||
    local.uid !== uid ||
    (local.mode & 0o022) !== 0 ||
    !folder.isDirectory() ||
    folder.uid !== uid ||
    (folder.mode & 0o7777) !== 0o700
  )
    throw new OperatorError("LINK_FILE_REJECTED");
  const fd = openSync(path, "wx", 0o600);
  const fileInfo = fstatSync(fd);
  if (
    !fileInfo.isFile() ||
    fileInfo.uid !== uid ||
    (fileInfo.mode & 0o7777) !== 0o600 ||
    fileInfo.nlink !== 1
  ) {
    closeSync(fd);
    throw new OperatorError("LINK_FILE_REJECTED");
  }
  return {
    deliver: async (token: string) => {
      const url = new URL(page, origin);
      url.hash = new URLSearchParams({ token }).toString();
      writeFileSync(fd, url.href + "\n");
      fsyncSync(fd);
    },
    close(sent: boolean) {
      closeSync(fd);
      if (!sent) {
        const current = lstatSync(path);
        if (fileInfo.ino === current.ino && fileInfo.dev === current.dev) unlinkSync(path);
      }
    },
  };
}

const string = { type: "string" } as const;
export const linkOptions = {
  config: string,
  keys: string,
  "reason-file": string,
  "link-file": string,
  apply: { type: "boolean" },
  "local-compose": { type: "boolean" },
} as const;

type LinkValues = ReturnType<typeof parseArgs<{ options: typeof linkOptions }>>["values"];

export async function issueLocalLink(
  { values, tokens }: { values: LinkValues; tokens: unknown[] },
  page: "/admin-invite" | "/admin-recover",
  issue: (
    admin: ReturnType<typeof readSettings>,
    deliver: (token: string) => Promise<void>,
  ) => Promise<void>,
) {
  const { config, keys, "reason-file": reason, "link-file": file } = values;
  if (
    !config ||
    !reason ||
    !file ||
    keys === "" ||
    !values.apply ||
    !values["local-compose"] ||
    tokens.length !== Object.keys(values).length ||
    !process.stdin.isTTY ||
    (process.env.NEXT_PUBLIC_APP_ENV ?? "local") !== "local" ||
    (process.env.EMAIL_DELIVERY_MODE ?? "dev") !== "dev"
  )
    throw new OperatorError("INVALID_REQUEST");
  const target = readOperatorConfiguration(config);
  verifyOperatorReason(reason);
  const admin = readSettings(keys);
  process.env.DATABASE_URL = target.databaseUrl;
  const db = getDatabase();
  try {
    await verifyOperatorDatabaseTarget(db, target);
    const [permissions] = await db.$client`select bool_and(
      has_table_privilege(current_user, relation, 'SELECT') and
      has_table_privilege(current_user, relation, 'INSERT') and
      not has_table_privilege(current_user, relation, 'UPDATE,DELETE,TRUNCATE')
    ) as valid from (values ('public.console_admin_registration'),('public.console_admin_event')) as tables(relation)`;
    if (!permissions?.valid) throw new OperatorError("DATABASE_TARGET_REJECTED");
    const link = reserveLink(file, admin.baseURL, page);
    let sent = false;
    try {
      await issue(admin, link.deliver);
      sent = true;
    } finally {
      link.close(sent);
    }
    return { success: true, delivery: "local-file" };
  } finally {
    await db.$client.end();
  }
}

export function runLinkCommand(main: () => Promise<unknown>) {
  main()
    .then((result) => console.log(JSON.stringify(result)))
    .catch((error: unknown) => {
      console.error(JSON.stringify({ success: false, code: operatorFailure(error) }));
      process.exitCode = 1;
    });
}
