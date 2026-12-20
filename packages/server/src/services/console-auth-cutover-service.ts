import "server-only";
import { SYSTEM_ROLE } from "@oioi-bwg/contracts/authorization";

import { createHash } from "node:crypto";
import type { Database } from "../db";
import { AppError } from "../errors/app-error";
import {
  cutoverSuper,
  cutoverTargets,
  revokeCutoverTargets,
} from "../repositories/console-auth-cutover-repository";
import { readLoginFacts } from "../repositories/console-login-repository";

// 운영자 도구 전용. Auth.js 서명 키 교체와 진입점 중단은 호스트에서 따로 진행한다.
export function consoleAuthCutover(
  db: Database,
  request: {
    organizationId: string;
    mode: "cutover" | "abort";
    database: { name: string; role: string; serverStartedAt: string };
    confirmation?: string;
  },
) {
  const { organizationId, mode, confirmation } = request;
  const apply = confirmation !== undefined;
  return db.transaction(
    async (tx) => {
      const targets = await cutoverTargets(tx, apply);
      const id = await cutoverSuper(tx, organizationId, apply);
      const facts = id ? await readLoginFacts(tx, organizationId, { id }, apply) : undefined;
      const superReady =
        facts?.role === SYSTEM_ROLE.SUPER_ADMIN &&
        !!facts.hash &&
        !!facts.encryptedSecret &&
        !!facts.factor;
      const summary = {
        scope: "all-console",
        mode,
        superReady,
        sessions: targets.sessions.count,
        loginProofs: targets.proofs.count,
        operators: targets.operators.count,
        push: targets.push.count,
      };
      if (mode === "cutover" && !superReady)
        return { success: false, code: "SUPER_NOT_READY", ...summary };
      const confirm = createHash("sha256")
        .update(
          JSON.stringify([
            "console-cutover-v1",
            request.database,
            organizationId,
            mode,
            id,
            facts?.version,
            targets,
          ]),
        )
        .digest("hex");
      if (!apply) return { success: true, applied: false, ...summary, confirm };
      if (confirmation !== confirm) throw new AppError("FORBIDDEN");
      await revokeCutoverTargets(tx);
      return { success: true, applied: true, ...summary };
    },
    apply ? undefined : { accessMode: "read only", isolationLevel: "repeatable read" },
  );
}
