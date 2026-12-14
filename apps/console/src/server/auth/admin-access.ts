import "server-only";

import { randomUUID } from "node:crypto";
import { lstat, realpath, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";

import { entityIdSchema } from "@oioi-bwg/contracts/entity-id";
import { AppError } from "@oioi-bwg/server/errors/app-error";

import { getLocalConsoleSessionConfig } from "@/shared/config/console-runtime";

import { getConsoleMfaKey } from "./authenticate-console";

export function adminAccessConfig() {
  const config = getLocalConsoleSessionConfig();
  if (!config) return null;
  return {
    ...config,
    organizationId: entityIdSchema.parse(config.organizationId),
    mfaKey: getConsoleMfaKey(),
  };
}
export function adminAccessEnabled() {
  try {
    return !!adminAccessConfig();
  } catch {
    return false;
  }
}

// 로컬 전용 수신함. 브라우저 응답·로그에 초대 토큰이나 수신자 주소를 담지 않는다.
export function localInvitationDelivery(baseURL: string) {
  return async (_email: string, token: string) => {
    const dir = process.env.CONSOLE_LOCAL_INVITATION_DIR;
    if (!dir || !isAbsolute(dir) || (await realpath(dir)) !== dir || !process.getuid)
      throw new AppError("FORBIDDEN");
    const stat = await lstat(dir);
    if (!stat.isDirectory() || stat.uid !== process.getuid() || (stat.mode & 0o777) !== 0o700)
      throw new AppError("FORBIDDEN");
    const link = new URL("/admin-invite", baseURL);
    link.hash = new URLSearchParams({ token }).toString();
    await writeFile(join(dir, randomUUID() + ".txt"), link.href + "\n", {
      mode: 0o600,
      flag: "wx",
    });
  };
}
