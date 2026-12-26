import "server-only";
import { SYSTEM_ROLE } from "@oioi-bwg/contracts/authorization";

import { createHash } from "node:crypto";
import { auditAction } from "../audit/console-actions";
import type { Database } from "../db";
import { createEntityId } from "../db/entity-id";
import { AppError } from "../errors/app-error";
import {
  cutoverSuper,
  cutoverTargets,
  revokeCutoverTargets,
} from "../repositories/console-auth-cutover-repository";
import { readLoginFacts } from "../repositories/console-login-repository";
import { recordConsoleAudit, recordOperatorRevocations } from "./console-audit";

// 운영자 도구 전용. Auth.js 서명 키 교체와 진입점 중단은 호스트에서 따로 진행한다.
export function consoleAuthCutover(
  db: Database,
  request: {
    organizationId: string;
    operatorUid: number;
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
      const details = {
        scope: "all-console" as const,
        mode,
        sessions: targets.sessions.count,
        loginProofs: targets.proofs.count,
        operators: targets.operators.count,
        push: targets.push.count,
      };
      const summary = { ...details, superReady };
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
      // 전체 집계의 조직은 최초 슈퍼를 확인한 기준이다. 실제 승인 회수는 각 연결의 조직에 기록한다.
      if (details.sessions + details.loginProofs + details.operators + details.push > 0) {
        const actor = { channel: "host", uid: request.operatorUid } as const;
        if (details.operators) await recordOperatorRevocations(tx, "all", actor, mode);
        await revokeCutoverTargets(tx);
        await recordConsoleAudit(tx, {
          id: createEntityId(),
          organizationId,
          actor,
          action: auditAction.sessionsRevoked,
          outcome: "success",
          details,
        });
      }
      return { success: true, applied: true, ...summary };
    },
    apply ? undefined : { accessMode: "read only", isolationLevel: "repeatable read" },
  );
}
