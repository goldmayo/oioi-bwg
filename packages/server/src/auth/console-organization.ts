import "server-only";

import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { organization } from "better-auth/plugins";
import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/organization/access";
import type { PgTable } from "drizzle-orm/pg-core";

import type { DbExecutor } from "../db";
import { createEntityId } from "../db/entity-id";
import { delegatedCarouselActions } from "./console-ability";

const ac = createAccessControl({ ...defaultStatements, HomeCarousel: delegatedCarouselActions });
const owner = ac.newRole({
  ac: ["create", "read", "update", "delete"],
  HomeCarousel: delegatedCarouselActions,
});

/** 역할 변경 시 호출자가 감사 기록에도 쓰는 동일한 Drizzle tx에 어댑터를 바인딩한다. */
export function consoleOrganizationOptions(executor: DbExecutor, schema: Record<string, PgTable>) {
  return {
    advanced: { database: { generateId: createEntityId } },
    database: drizzleAdapter(executor, { provider: "pg", schema, transaction: false }),
    plugins: [
      organization({
        ac,
        roles: { owner },
        dynamicAccessControl: { enabled: true },
        allowUserToCreateOrganization: false,
        disableOrganizationDeletion: true,
        requireEmailVerificationOnInvitation: true,
      }),
    ],
  };
}
