import "server-only";

import { SYSTEM_ROLE } from "@oioi-bwg/contracts/authorization";
import {
  adminCommandSchema,
  adminOverviewSchema,
  consoleQuerySourceSchema,
  delegatedPermissions,
} from "@oioi-bwg/contracts/console-admin";
import { z } from "zod";
import { auditAction } from "../audit/console-actions";
import { administrationApi } from "../auth/console-admin-auth";
import { getDatabase } from "../db";
import { createEntityId } from "../db/entity-id";
import { AppError } from "../errors/app-error";
import {
  isBootstrapSuper,
  lockConsoleAuthenticationFacts,
} from "../repositories/admin-mfa-repository";
import * as admins from "../repositories/console-admin-repository";
import * as roles from "../repositories/console-role-repository";
import {
  findConsoleSessionFacts,
  revokeTransferredSessions,
} from "../repositories/console-auth-session-repository";
import { revokeOperatorConnections } from "../repositories/operator-session-repository";
import {
  adminFailure,
  validateAdminConfig,
  deliverGrant,
  deny,
  type AdminConfig,
  type DeliverInvitation,
} from "./console-admin-enrollment";
import { recordConsoleAudit, recordOperatorRevocations } from "./console-audit";
import { recordAccessDenial } from "./console-access-audit";
import { isCurrentConsoleMfa } from "./console-mfa-revocation-service";

const commandSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list"), source: consoleQuerySourceSchema.default("direct") }),
  ...adminCommandSchema.options,
]);

// 같은 403으로 응답하는 입력 오류·업무 충돌과 검증된 주체의 인가 거절을 구별한다.
class AdminAccessDenied extends AppError {
  constructor(readonly actorId: string) {
    super("FORBIDDEN");
  }
}

// 기존 접두사 없는 이력은 HomeCarousel이다. 새 이력에는 모든 리소스를 명시한다.
function auditActions(permission: z.output<typeof delegatedPermissions>) {
  return Object.entries(permission).flatMap(
    ([subject, actions]) => actions?.map((action) => `${subject}:${action}`) ?? [],
  );
}

export async function manageConsoleAdmins(
  config: AdminConfig,
  cookie: string | null,
  input: z.input<typeof commandSchema>,
  delivery: { channel: "mail" | "local"; deliver: DeliverInvitation },
) {
  validateAdminConfig(config);
  if (!cookie) throw new AppError("UNAUTHENTICATED");
  const parsed = commandSchema.safeParse(input);
  if (!parsed.success) deny();
  const cmd = parsed.data;
  const { organizationId } = config;
  const result = await getDatabase()
    .transaction(async (tx) => {
      const api = administrationApi(tx, config);
      const headers = new Headers({ cookie });
      const identity = await api.getSession({
        headers,
        query: { disableRefresh: true, disableCookieCache: true },
      });
      if (!identity || identity.session.userId !== identity.user.id)
        throw new AppError("UNAUTHENTICATED");
      const actorId = identity.user.id;
      if (!(await admins.lockOrganization(tx, organizationId))) deny();
      const actor = await admins.readSuper(tx, organizationId, actorId);
      if (!actor) {
        const { id, token } = identity.session;
        const facts = await findConsoleSessionFacts(tx, actorId, id, token);
        if (
          facts?.organizationId === organizationId &&
          facts.emailVerified &&
          isCurrentConsoleMfa(facts)
        )
          throw new AdminAccessDenied(actorId);
        deny();
      }
      const session = await roles.currentSession(
        tx,
        organizationId,
        identity.session,
        actor.version,
      );
      if (!session) deny();
      if (cmd.action === "list") {
        const result = await roles.managementOverview(tx, organizationId);
        const overview = adminOverviewSchema.parse({
          members: result.members,
          invitations: result.invitations.map((row) => ({
            ...row,
            expiresAt: row.expiresAt.toISOString(),
          })),
          roles: result.roles.map(({ id, role, permission }) => ({
            id,
            role,
            permission: JSON.parse(permission),
          })),
        });
        await recordConsoleAudit(tx, {
          id: createEntityId(),
          organizationId,
          actor: { channel: "console", accountId: actorId },
          action: auditAction.adminListResponse,
          outcome: "responded",
          details: {
            source: cmd.source,
            memberCount: overview.members.length,
            invitationCount: overview.invitations.length,
            masked: true,
          },
        });
        return overview;
      }
      if (Date.now() - session.createdAt.getTime() > 15 * 60 * 1000)
        throw new AppError("UNAUTHENTICATED");
      const scope = { api, tx, organizationId, headers, actorId, version: actor.version };
      const change = await execute(scope, cmd);
      const mail = await recordChange(scope, cmd, change, delivery.channel);
      return { targetId: change.targetId, grantId: change.grantId, mail };
    })
    .catch(async (error: unknown) => {
      if (error instanceof AdminAccessDenied) {
        await recordAccessDenial(
          {
            organizationId,
            actor: { channel: "console", accountId: error.actorId },
          },
          "admin",
        );
        deny();
      }
      return adminFailure(error);
    });
  if ("roles" in result) return result;
  if (!result.grantId) return { targetId: result.targetId };
  const outcome = await deliverGrant(config, result.grantId, delivery.deliver).catch(adminFailure);
  const mail = result.mail;
  // 외부 호출은 재시도하지 않는다. 결과 기록 실패와 제공자의 제출 거절도 구별한다.
  if (mail && outcome !== "unconfirmed") {
    await getDatabase()
      .transaction((tx) =>
        recordConsoleAudit(tx, {
          id: createEntityId(),
          organizationId,
          actor: mail.actor,
          action: auditAction.mailSubmission,
          outcome,
          details: { requestId: mail.id },
        }),
      )
      .catch(adminFailure);
  }
  return {
    targetId: result.targetId,
    delivery: outcome === "submitted" ? outcome : ("failed" as const),
  };
}

type Scope = {
  api: ReturnType<typeof administrationApi>;
  tx: import("../db").Transaction;
  organizationId: string;
  headers: Headers;
  actorId: string;
  version: number;
};
type Mutation = Exclude<z.output<typeof commandSchema>, { action: "list" }>;
type Change = {
  targetId: string;
  name: string;
  grantId?: string;
  unchanged?: true;
  previousRoleId?: string;
  nextRoleId?: string;
};

async function recordChange(
  scope: Scope,
  cmd: Mutation,
  change: Change,
  channel: "mail" | "local",
) {
  if (change.unchanged) return;
  const { actorId, organizationId, tx } = scope;
  const adminEventId = createEntityId();
  await admins.recordAdminEvent(tx, {
    id: adminEventId,
    actorId,
    organizationId,
    action: cmd.action === "resend" ? "invite" : cmd.action,
    targetId: change.targetId,
    role: change.name,
    actions: "permission" in cmd ? auditActions(cmd.permission) : null,
  });
  const actor = { channel: "console", accountId: actorId } as const;
  const base = { organizationId, actor, outcome: "success" } as const;
  const { previousRoleId, nextRoleId } = change;
  if (cmd.action === "resend") {
    await recordConsoleAudit(tx, {
      ...base,
      id: createEntityId(),
      action: auditAction.invitationResent,
      details: { adminEventId },
    });
  }
  if (previousRoleId && nextRoleId) {
    await recordConsoleAudit(tx, {
      ...base,
      id: createEntityId(),
      action: auditAction.roleReplaced,
      details: { adminEventId, previousRoleId, nextRoleId },
    });
  } else if (previousRoleId && cmd.action === "revoke") {
    await recordConsoleAudit(tx, {
      ...base,
      id: createEntityId(),
      action: auditAction.roleRevoked,
      details: { adminEventId, previousRoleId },
    });
  }
  if (!change.grantId || channel !== "mail") return;
  const id = createEntityId();
  await recordConsoleAudit(tx, {
    id,
    organizationId,
    actor,
    action: auditAction.mailRequested,
    outcome: "requested",
    details: { adminEventId },
  });
  return { id, actor };
}

async function execute(scope: Scope, cmd: Mutation): Promise<Change> {
  const { api, tx, organizationId, headers, actorId } = scope;
  if (cmd.action === "cancel") {
    const invite = await roles.pendingInvite(tx, organizationId, cmd.invitationId);
    if (!invite?.role) deny();
    if (invite.inviterId !== actorId) throw new AdminAccessDenied(actorId);
    await api.cancelInvitation({ headers, body: { invitationId: invite.id } });
    await roles.dropGrant(tx, invite.id);
    return { targetId: invite.id, name: invite.role };
  }
  if (cmd.action === "revoke") return changeMember(scope, cmd);
  if (cmd.action === "resend") {
    const existing = await roles.pendingInvite(tx, organizationId, cmd.invitationId);
    if (!existing?.role || existing.expiresAt.getTime() <= Date.now()) deny();
    if (existing.inviterId !== actorId) throw new AdminAccessDenied(actorId);
    return invite(scope, existing.email, existing.role, existing.id);
  }
  const name = cmd.role;
  if (cmd.action === "createRole") {
    const created = await api.createOrgRole({
      headers,
      body: { organizationId, role: name, permission: cmd.permission },
    });
    return { targetId: created.roleData.id, name };
  }
  const assigned = await admins.findAdminRole(tx, organizationId, name);
  if (!assigned) deny();
  const roleId = assigned.id;
  if (cmd.action === "updateRole") {
    const current = delegatedPermissions.safeParse(JSON.parse(assigned.permission));
    if (current.success && samePermissions(current.data, cmd.permission))
      return { targetId: roleId, name, unchanged: true };
    if (!cmd.permission.WaveformSource) {
      const target = { organizationId, role: name };
      await recordOperatorRevocations(
        tx,
        target,
        { channel: "console", accountId: actorId },
        "roleRevoked",
      );
      await revokeOperatorConnections(tx, target);
    }
    await api.updateOrgRole({
      headers,
      body: { organizationId, roleId, data: { permission: cmd.permission } },
    });
    return { targetId: roleId, name };
  }
  if (cmd.action === "deleteRole") {
    if (await roles.roleInUse(tx, organizationId, name)) deny();
    await api.deleteOrgRole({ headers, body: { organizationId, roleId } });
    return { targetId: roleId, name };
  }
  if (!delegatedPermissions.safeParse(JSON.parse(assigned.permission)).success) deny();
  if (cmd.action === "assign") return changeMember(scope, cmd, roleId);
  return invite(scope, cmd.email, cmd.role);
}

function samePermissions(
  before: z.output<typeof delegatedPermissions>,
  after: z.output<typeof delegatedPermissions>,
) {
  const oldActions = new Set(auditActions(before));
  const next = auditActions(after);
  return oldActions.size === next.length && next.every((action) => oldActions.has(action));
}

async function invite(
  scope: Scope,
  email: string,
  name: string,
  previousId?: string,
): Promise<Change> {
  const { tx, headers, api, organizationId, actorId, version } = scope;
  if (previousId) {
    const role = await admins.findAdminRole(tx, organizationId, name);
    if (!role || !delegatedPermissions.safeParse(JSON.parse(role.permission)).success) deny();
  }
  if (await admins.emailTaken(tx, email)) deny();
  const invitation = await api.createInvitation({
    headers,
    body: { organizationId, role: name, email, resend: !!previousId },
  });
  if (
    invitation.role !== name ||
    invitation.inviterId !== actorId ||
    invitation.email !== email ||
    (previousId && previousId !== invitation.id) ||
    invitation.organizationId !== organizationId
  )
    deny();
  const grantId = await admins.saveGrant(
    tx,
    { actorId, organizationId, version, email, role: name, invitationId: invitation.id },
    invitation.expiresAt,
  );
  return { targetId: invitation.id, name, grantId };
}

async function changeMember(
  scope: Scope,
  cmd: Extract<Mutation, { action: "assign" | "revoke" }>,
  nextRoleId?: string,
): Promise<Change> {
  const { organizationId, tx, actorId, headers, api } = scope;
  const targetId = cmd.userId;
  if (targetId === actorId || (await isBootstrapSuper(tx, targetId)))
    throw new AdminAccessDenied(actorId);
  const { account } = await lockConsoleAuthenticationFacts(tx, targetId);
  if (!account || account.role !== "ADMIN") deny();
  const current = await roles.memberForUpdate(tx, organizationId, targetId);
  if (current?.role === SYSTEM_ROLE.SUPER_ADMIN || current?.role === SYSTEM_ROLE.OWNER)
    throw new AdminAccessDenied(actorId);
  if (cmd.action === "assign" && current?.role === cmd.role)
    return { targetId, name: cmd.role, unchanged: true };
  // 이전 역할 행이 없는 구 멤버십도 회수할 수 있어야 한다. 없는 ID는 추정하지 않는다.
  const previousRoleId = current
    ? (await admins.findAdminRole(tx, organizationId, current.role))?.id
    : undefined;
  const target = { accountId: targetId };
  await recordOperatorRevocations(
    tx,
    target,
    { channel: "console", accountId: actorId },
    cmd.action === "revoke" ? "roleRevoked" : "roleReplaced",
  );
  await revokeOperatorConnections(tx, target);
  if (cmd.action === "revoke") {
    if (!current) deny();
    await api.removeMember({ headers, body: { organizationId, memberIdOrEmail: current.id } });
    await revokeTransferredSessions(tx, targetId, "access");
    return { targetId, name: current.role, previousRoleId };
  }
  if (current)
    await api.updateMemberRole({
      headers,
      body: { organizationId, memberId: current.id, role: cmd.role },
    });
  else if (!(await roles.restoreMember(tx, organizationId, targetId, cmd.role))) deny();
  return { targetId, name: cmd.role, previousRoleId, nextRoleId };
}
