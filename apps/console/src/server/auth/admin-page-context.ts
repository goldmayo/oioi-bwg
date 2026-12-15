import "server-only";

import { AppError } from "@oioi-bwg/server/errors/app-error";
import { forbidden, redirect } from "next/navigation";

import { logAuthRejection } from "@/server/observability/auth-rejection-logger";

import { getLocalConsoleSessionConfig } from "@/shared/config/console-runtime";

import { getRequestAuthorization, type RequestAuthorization } from "./request-context";

function requestLogin(authorization?: RequestAuthorization): never {
  logAuthRejection(authorization, "login_redirect_requested", "admin-rsc");
  redirect(getLocalConsoleSessionConfig() ? "/admin-access" : "/admin-login");
}

/** 레이아웃 진입만으로 업무 권한을 부여하지 않는다. 각 페이지가 서비스 호출 전에 다시 검사한다. */
async function authorizePage(page: "workspace" | "homeCarousel" | "admin") {
  const authorization = await getRequestAuthorization().catch(rethrowAdminPageError);
  const context = authorization.context;
  if (!context.user) requestLogin(authorization);
  const canManage = context.ability.can("manage", "all");
  const canReadCarousel = context.ability.can("read", "HomeCarousel");
  const allowed = {
    workspace: canManage || canReadCarousel,
    homeCarousel: canReadCarousel,
    admin: canManage,
  };
  if (!allowed[page]) {
    logAuthRejection(authorization, "access_denied_requested", "admin-rsc");
    forbidden();
  }
  return { context, consoleSession: authorization.consoleSession };
}

export function getAdminWorkspaceAuthorization() {
  return authorizePage("workspace");
}

export async function getAdminPageContext(page: "homeCarousel" | "admin" = "admin") {
  return (await authorizePage(page)).context;
}

/** 알려진 인증 실패만 RSC 이동/거부로 번역하고 나머지 예외는 원본 그대로 전달한다. */
export function rethrowAdminPageError(error: unknown, authorization?: RequestAuthorization): never {
  if (error instanceof AppError) {
    if (error.code === "UNAUTHENTICATED") {
      requestLogin(authorization);
    }
    if (error.code === "FORBIDDEN") {
      logAuthRejection(authorization, "access_denied_requested", "admin-rsc");
      forbidden();
    }
  }
  throw error;
}
