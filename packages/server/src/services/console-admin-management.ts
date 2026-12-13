import "server-only";

import { entityIdSchema } from "@oioi-bwg/contracts/entity-id";
import { requestSignupOtpSchema } from "@oioi-bwg/contracts/signup";
import { z } from "zod";
import {
  buildDelegatedConsoleAbility,
  type delegatedCarouselActions,
} from "../auth/console-ability";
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
  adminFailure,
  validateAdminConfig,
  deliverGrant,
  deny,
  type AdminConfig,
  type DeliverInvitation,
} from "./console-admin-enrollment";

const role = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z][a-z0-9_-]{0,62}$/)
  .refine((name) => !["owner", "super_admin", "constructor", "prototype"].includes(name));
const delegatedPermissions = z.custom<{
  HomeCarousel: (typeof delegatedCarouselActions)[number][];
}>((value) => buildDelegatedConsoleAbility(value).rules.length > 0);
const commandSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list") }),
  z.strictObject({ action: z.literal("createRole"), role, permission: delegatedPermissions }),
  z.strictObject({ action: z.literal("updateRole"), role, permission: delegatedPermissions }),
  z.strictObject({ action: z.literal("deleteRole"), role }),
  z.strictObject({
    action: z.literal("invite"),
    role,
    email: requestSignupOtpSchema.shape.email.toLowerCase(),
    resend: z.boolean().optional(),
  }),
  z.strictObject({ action: z.literal("cancel"), invitationId: entityIdSchema }),
  z.strictObject({ action: z.literal("assign"), userId: entityIdSchema, role }),
  z.strictObject({ action: z.literal("revoke"), userId: entityIdSchema }),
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
      if (
        !actor ||
        !(await roles.currentSession(tx, organizationId, identity.session, actor.version))
      )
        deny();
      const action = cmd.action;
      if (action === "list") return roles.managementOverview(tx, organizationId);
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
        actions: "permission" in cmd ? cmd.permission.HomeCarousel : null,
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
  const { api, tx, organizationId, headers, actorId, version } = scope;
  if (cmd.action === "cancel") {
    const invite = await roles.pendingInvite(tx, organizationId, cmd.invitationId);
    if (!invite?.role || invite.inviterId !== actorId) deny();
    await api.cancelInvitation({ headers, body: { invitationId: invite.id } });
    await roles.dropGrant(tx, invite.id);
    return { targetId: invite.id, name: invite.role };
  }
  if (cmd.action === "revoke") return changeMember(scope, cmd);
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
  if (await admins.emailTaken(tx, cmd.email)) deny();
  const invitation = await api.createInvitation({
    headers,
    body: { organizationId, role: name, email: cmd.email, resend: cmd.resend ?? false },
  });
  if (
    invitation.role !== name ||
    invitation.inviterId !== actorId ||
    invitation.email !== cmd.email ||
    invitation.organizationId !== organizationId
  )
    deny();
  const grantId = await admins.saveGrant(
    tx,
    { actorId, organizationId, version, email: cmd.email, role: name, invitationId: invitation.id },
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
