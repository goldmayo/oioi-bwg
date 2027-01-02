import "server-only";

import { SYSTEM_ROLE } from "@oioi-bwg/contracts/authorization";
import { and, eq, exists, isNotNull, isNull, notExists } from "drizzle-orm";

import type { DbExecutor } from "../db";
import {
  account,
  adminMfa,
  consoleAdminRegistration as registration,
  consoleAuthSchema as auth,
} from "../db/schema";

/** 비동기 작업에는 사용자 세션이 없다. 내역 생성과 발송 시점마다 현재 관리 권한을 대조한다. */
export function notificationRecipients(db: DbExecutor, organizationId: string | null) {
  const { member, user, twoFactor } = auth;
  const registered = db.select({ id: registration.accountId }).from(registration);
  const authorized =
    organizationId === null
      ? notExists(registered.where(eq(registration.accountId, account.id)))
      : exists(
          registered
            .innerJoin(
              member,
              and(
                eq(member.organizationId, registration.organizationId),
                eq(member.userId, registration.accountId),
              ),
            )
            .innerJoin(user, eq(user.id, member.userId))
            .innerJoin(twoFactor, eq(twoFactor.userId, user.id))
            .where(
              and(
                eq(registration.accountId, account.id),
                eq(registration.organizationId, organizationId),
                isNull(registration.invitationId),
                eq(member.role, SYSTEM_ROLE.SUPER_ADMIN),
                eq(user.emailVerified, true),
                eq(user.twoFactorEnabled, true),
                eq(twoFactor.verified, true),
              ),
            ),
        );
  return db
    .select({ id: account.id, version: adminMfa.version })
    .from(account)
    .innerJoin(adminMfa, eq(adminMfa.accountId, account.id))
    .where(
      and(
        eq(account.status, "ACTIVE"),
        eq(account.role, "ADMIN"),
        isNotNull(adminMfa.enabledAt),
        authorized,
      ),
    )
    .as("notification_recipient");
}
