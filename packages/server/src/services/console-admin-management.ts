import "server-only";

import { entityIdSchema } from "@oioi-bwg/contracts/entity-id";
import { requestSignupOtpSchema } from "@oioi-bwg/contracts/signup";
import { z } from "zod";
import { delegatedPermissions } from "../auth/console-ability";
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
const commandSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list") }),
  z.strictObject({ action: z.literal("createRole"), role, permission: delegatedPermissions }),
  z.strictObject({ action: z.literal("updateRole"), role, permission: delegatedPermissions }),
  z.strictObject({ action: z.literal("deleteRole"), role }),
  z.strictObject({
    action: z.literal("invite"),
    role,
    email: requestSignupOtpSchema.shape.email.toLowerCase(),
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
      let targetId: string;
      let grantId: string | undefined;
      let name = "role" in cmd ? cmd.role : undefined;
      if (action === "createRole") {
        const created = await api.createOrgRole({
          headers,
          body: { organizationId, role: cmd.role, permission: cmd.permission },
        });
        targetId = created.roleData.id;
      } else if (action === "cancel") {
        const invite = await roles.pendingInvite(tx, organizationId, cmd.invitationId);
        if (!invite) deny();
        await api.cancelInvitation({ headers, body: { invitationId: invite.id } });
        await roles.dropGrant(tx, invite.id);
        targetId = invite.id;
        name = invite.role ?? undefined;
      } else {
        const assigned = name ? await admins.findAdminRole(tx, organizationId, name) : null;
        if (name && !assigned) deny();
        if (action === "updateRole") {
          targetId = assigned!.id;
          await api.updateOrgRole({
            headers,
            body: { organizationId, roleId: targetId, data: { permission: cmd.permission } },
          });
        } else if (action === "deleteRole") {
          if (await roles.roleInUse(tx, organizationId, cmd.role)) deny();
          targetId = assigned!.id;
          await api.deleteOrgRole({ headers, body: { organizationId, roleId: targetId } });
        } else {
          if (assigned && !delegatedPermissions.safeParse(JSON.parse(assigned.permission)).success)
            deny();
          if (action === "invite") {
            if (await admins.emailTaken(tx, cmd.email)) deny();
            const invitation = await api.createInvitation({
              headers,
              body: { organizationId, role: cmd.role, email: cmd.email },
            });
            targetId = invitation.id;
            grantId = await admins.saveGrant(
              tx,
              {
                actorId,
                organizationId,
                version: actor.version,
                email: cmd.email,
                role: cmd.role,
                invitationId: targetId,
              },
              invitation.expiresAt,
            );
          } else {
            targetId = cmd.userId;
            if (targetId === actorId || (await isBootstrapSuper(tx, targetId))) deny();
            const { account } = await lockConsoleAuthenticationFacts(tx, targetId);
            if (!account || account.role !== "ADMIN") deny();
            const current = await roles.memberForUpdate(tx, organizationId, targetId);
            if (current?.role === "super_admin" || current?.role === "owner") deny();
            if (action === "revoke") {
              if (!current) deny();
              name = current.role;
              await api.removeMember({
                headers,
                body: { organizationId, memberIdOrEmail: current.id },
              });
              await revokeTransferredSessions(tx, targetId, "access");
            } else if (current) {
              await api.updateMemberRole({
                headers,
                body: { organizationId, memberId: current.id, role: cmd.role },
              });
            } else if (!(await roles.restoreMember(tx, organizationId, targetId, cmd.role))) deny();
          }
        }
      }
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
  if (result.grantId) await deliverGrant(config, result.grantId, deliver).catch(adminFailure);
  return { targetId: result.targetId };
}
