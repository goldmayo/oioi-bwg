import "server-only";

import { adminCommandSchema, delegatedPermissions } from "@oioi-bwg/contracts/console-admin";
import { z } from "zod";
import { administrationApi } from "../auth/console-admin-auth";
import { getDatabase } from "../db";
import { AppError } from "../errors/app-error";
import {
  isBootstrapSuper,
  lockConsoleAuthenticationFacts,
} from "../repositories/admin-mfa-repository";
import * as admins from "../repositories/console-admin-repository";
import * as roles from "../repositories/console-role-repository";
import { revokeTransferredSessions } from "../repositories/console-auth-session-repository";
import {
  revokeOperatorConnections,
  revokeRoleOperatorConnections,
} from "../repositories/operator-session-repository";
import {
  adminFailure,
  validateAdminConfig,
  deliverGrant,
  deny,
  type AdminConfig,
  type DeliverInvitation,
} from "./console-admin-enrollment";

const commandSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list") }),
  ...adminCommandSchema.options,
]);

export async function manageConsoleAdmins(
  config: AdminConfig,
  cookie: string | null,
  input: z.input<typeof commandSchema>,
  deliver: DeliverInvitation,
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
      if (!actor) deny();
      const session = await roles.currentSession(
        tx,
        organizationId,
        identity.session,
        actor.version,
      );
      if (!session) deny();
      if (cmd.action === "list") {
        const result = await roles.managementOverview(tx, organizationId);
        return {
          members: result.members,
          invitations: result.invitations.map((row) => ({
            ...row,
            expiresAt: row.expiresAt.toISOString(),
          })),
          roles: result.roles.map(({ id, role, permission }) => {
            const grants = delegatedPermissions.parse(JSON.parse(permission));
            return {
              id,
              role,
              actions: grants.HomeCarousel ?? [],
              operator: !!grants.WaveformSource,
            };
          }),
        };
      }
      if (Date.now() - session.createdAt.getTime() > 15 * 60 * 1000)
        throw new AppError("UNAUTHENTICATED");
      const action = cmd.action === "resend" ? "invite" : cmd.action;
      const { targetId, name, grantId } = await execute(
        { api, tx, organizationId, headers, actorId, version: actor.version },
        cmd,
      );
      await admins.recordAdminEvent(tx, {
        actorId,
        organizationId,
        action,
        targetId,
        role: name,
        actions:
          "permission" in cmd
            ? [
                ...(cmd.permission.HomeCarousel ?? []),
                ...(cmd.permission.WaveformSource ?? []).map(
                  (action) => "WaveformSource:" + action,
                ),
              ]
            : null,
      });
      return { targetId, grantId };
    })
    .catch(adminFailure);
  if ("roles" in result) return result;
  if (result.grantId)
    return {
      targetId: result.targetId,
      delivery: await deliverGrant(config, result.grantId, deliver).catch(adminFailure),
    };
  return { targetId: result.targetId };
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
type Change = { targetId: string; name: string; grantId?: string };

async function execute(scope: Scope, cmd: Mutation): Promise<Change> {
  const { api, tx, organizationId, headers, actorId } = scope;
  if (cmd.action === "cancel") {
    const invite = await roles.pendingInvite(tx, organizationId, cmd.invitationId);
    if (!invite?.role || invite.inviterId !== actorId) deny();
    await api.cancelInvitation({ headers, body: { invitationId: invite.id } });
    await roles.dropGrant(tx, invite.id);
    return { targetId: invite.id, name: invite.role };
  }
  if (cmd.action === "revoke") return changeMember(scope, cmd);
  if (cmd.action === "resend") {
    const existing = await roles.pendingInvite(tx, organizationId, cmd.invitationId);
    if (
      !existing?.role ||
      existing.inviterId !== actorId ||
      existing.expiresAt.getTime() <= Date.now()
    )
      deny();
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
    if (!cmd.permission.WaveformSource)
      await revokeRoleOperatorConnections(tx, organizationId, name);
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
  if (cmd.action === "assign") return changeMember(scope, cmd);
  return invite(scope, cmd.email, cmd.role);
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
): Promise<Change> {
  const { organizationId, tx, actorId, headers, api } = scope;
  const targetId = cmd.userId;
  if (targetId === actorId || (await isBootstrapSuper(tx, targetId))) deny();
  const { account } = await lockConsoleAuthenticationFacts(tx, targetId);
  if (!account || account.role !== "ADMIN") deny();
  const current = await roles.memberForUpdate(tx, organizationId, targetId);
  if (current?.role === "super_admin" || current?.role === "owner") deny();
  if (cmd.action === "revoke" || current?.role !== cmd.role)
    await revokeOperatorConnections(tx, targetId);
  if (cmd.action === "revoke") {
    if (!current) deny();
    await api.removeMember({ headers, body: { organizationId, memberIdOrEmail: current.id } });
    await revokeTransferredSessions(tx, targetId, "access");
    return { targetId, name: current.role };
  }
  if (current)
    await api.updateMemberRole({
      headers,
      body: { organizationId, memberId: current.id, role: cmd.role },
    });
  else if (!(await roles.restoreMember(tx, organizationId, targetId, cmd.role))) deny();
  return { targetId, name: cmd.role };
}
