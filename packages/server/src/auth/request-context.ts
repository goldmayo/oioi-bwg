import "server-only";

import { AppError } from "../errors/app-error";
import type { AppAbility } from "./ability";

export type AuthenticatedRequestContext = {
  user: { id: string };
  ability: AppAbility;
  /** Console에서 확인한 조직. 전환 전 Auth.js는 null, 그 외 경로는 미지정이다. */
  organizationId?: string | null;
  /** Operator bearer 인증으로 만든 제한된 문맥만 설정한다. */
  channel?: "operator";
};

export type GuestRequestContext = {
  user: null;
  ability: AppAbility;
};

export type RequestContext = AuthenticatedRequestContext | GuestRequestContext;

/** 인증이 필요한 service 경계에서 guest context를 거부한다. */
export function requireUser(ctx: RequestContext): asserts ctx is AuthenticatedRequestContext {
  if (!ctx.user) {
    throw new AppError("UNAUTHENTICATED");
  }
}
