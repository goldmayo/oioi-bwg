import "server-only";

import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { organization } from "better-auth/plugins";
import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/organization/access";
import type { Transaction } from "../db";
import { createEntityId } from "../db/entity-id";
import { consoleAuthSchema } from "../db/schema";
import { delegatedCarouselActions, delegatedWaveformActions } from "./console-ability";

const delegated = {
  HomeCarousel: delegatedCarouselActions,
  WaveformSource: delegatedWaveformActions,
};
const ac = createAccessControl({ ...defaultStatements, ...delegated });
const superAdmin = ac.newRole({
  ac: ["create", "read", "update", "delete"],
  member: ["update", "delete"],
  invitation: ["create", "cancel"],
  ...delegated,
});

// 공개 handler를 만들지 않는다. 발송은 서비스 트랜잭션이 끝난 뒤에 한다.
export function administrationApi(tx: Transaction, config: { baseURL: string; secret: string }) {
  return betterAuth({
    baseURL: config.baseURL,
    secret: config.secret,
    logger: { disabled: true },
    advanced: { cookiePrefix: "oioi-console", database: { generateId: createEntityId } },
    database: drizzleAdapter(tx, { provider: "pg", schema: consoleAuthSchema, transaction: false }),
    session: {
      deferSessionRefresh: true,
      disableSessionRefresh: true,
      cookieCache: { enabled: false },
    },
    plugins: [
      organization({
        ac,
        roles: { super_admin: superAdmin },
        creatorRole: "super_admin",
        dynamicAccessControl: { enabled: true },
        allowUserToCreateOrganization: false,
        disableOrganizationDeletion: true,
        requireEmailVerificationOnInvitation: true,
      }),
    ],
  }).api;
}
