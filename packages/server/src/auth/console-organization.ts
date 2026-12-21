import "server-only";

import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { organization } from "better-auth/plugins";
import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/organization/access";
import { PERMISSION_MATRIX, SUBJECT, SYSTEM_ROLE } from "@oioi-bwg/contracts/authorization";
import type { PgTable } from "drizzle-orm/pg-core";

import type { DbExecutor } from "../db";
import { createEntityId } from "../db/entity-id";

const carousel = { [SUBJECT.HOME_CAROUSEL]: PERMISSION_MATRIX.HomeCarousel.delegatable };
const ac = createAccessControl({ ...defaultStatements, ...carousel });
const owner = ac.newRole({
  ac: ["create", "read", "update", "delete"],
  ...carousel,
});

/** 역할 변경 시 호출자가 감사 기록에도 쓰는 동일한 Drizzle tx에 어댑터를 바인딩한다. */
export function consoleOrganizationOptions(executor: DbExecutor, schema: Record<string, PgTable>) {
  return {
    advanced: { database: { generateId: createEntityId } },
    database: drizzleAdapter(executor, { provider: "pg", schema, transaction: false }),
    plugins: [
      organization({
        ac,
        roles: { [SYSTEM_ROLE.OWNER]: owner },
        dynamicAccessControl: { enabled: true },
        allowUserToCreateOrganization: false,
        disableOrganizationDeletion: true,
        requireEmailVerificationOnInvitation: true,
      }),
    ],
  };
}
