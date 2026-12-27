import "server-only";

import { randomUUID } from "node:crypto";
import { lstat, realpath, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";

import { entityIdSchema } from "@oioi-bwg/contracts/entity-id";
import { AppError } from "@oioi-bwg/server/errors/app-error";

import { getAppEnvironment } from "@/shared/config/app-env";
import { getConsoleOrigin, getConsoleSessionConfig } from "@/shared/config/console-runtime";

import { getConsoleMfaKey } from "./authenticate-console";

export function adminAccessConfig() {
  const config = getConsoleSessionConfig();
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

// 권한 검사와 초대 커밋을 마친 뒤에만 전달한다. 요청 헤더로 링크 주소를 결정하지 않는다.
export function adminInvitationDelivery(baseURL: string) {
  const environment = getAppEnvironment();
  async function deliver(email: string, token: string) {
    if (getConsoleOrigin() !== baseURL || environment !== getAppEnvironment())
      throw new AppError("FORBIDDEN");
    if (environment === "production") {
      if (process.env.CONSOLE_INVITATION_EMAIL_ENABLED !== "true") throw new AppError("FORBIDDEN");
      const { createInvitationDelivery } =
        await import("@oioi-bwg/server/email/console-admin-invitation");
      return createInvitationDelivery(baseURL, process.env.CONSOLE_INVITATION_EMAIL_JSON)(
        email,
        token,
      );
    }
    if (
      environment !== "local" ||
      !["127.0.0.1", "localhost", "[::1]"].includes(new URL(baseURL).hostname)
    )
      throw new AppError("FORBIDDEN");
    const dir = process.env.CONSOLE_LOCAL_INVITATION_DIR;
    if (!process.getuid || !dir || !isAbsolute(dir) || (await realpath(dir)) !== dir)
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
  }
  return { channel: environment === "production" ? "mail" : "local", deliver } as const;
}
