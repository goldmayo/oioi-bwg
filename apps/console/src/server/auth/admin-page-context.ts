import "server-only";

import { consolePolicy, homeCarouselPolicy } from "@oioi-bwg/authorization";
import { AppError } from "@oioi-bwg/server/errors/app-error";
import { recordSensitiveDenial } from "@oioi-bwg/server/services/console-access-audit";
import { forbidden, redirect } from "next/navigation";

import { logAuthRejection } from "@/server/observability/auth-rejection-logger";

import { adminPaths } from "@/shared/config/admin-routes";
import { getConsoleSessionConfig } from "@/shared/config/console-runtime";

import {
  getRequestAuthorization,
  type RequestAuthorization,
  type RequestContext,
} from "./request-context";

/** 로그인 직후와 Operator 승인 후에 같은 관리 화면으로 복귀한다. */
export function getWorkspaceHome(ability: RequestContext["ability"]) {
  if (consolePolicy.canManage(ability)) return adminPaths.dashboard;
  if (homeCarouselPolicy.canView(ability)) return adminPaths.homeCarousel;
  return null;
}

const pagePolicies = {
  workspace: consolePolicy.canEnterWorkspace,
  homeCarousel: homeCarouselPolicy.canView,
  admin: consolePolicy.canManage,
  accounts: consolePolicy.canManage,
};

function requestLogin(authorization?: RequestAuthorization): never {
  logAuthRejection(authorization, "login_redirect_requested", "admin-rsc");
  redirect(getConsoleSessionConfig() ? "/admin-access" : "/admin-login");
}

/** 레이아웃 진입만으로 업무 권한을 부여하지 않는다. 각 페이지가 서비스 호출 전에 다시 검사한다. */
async function authorizePage(page: keyof typeof pagePolicies) {
  const authorization = await getRequestAuthorization().catch(rethrowAdminPageError);
  const context = authorization.context;
  if (!context.user) requestLogin(authorization);
  if (!pagePolicies[page](context.ability)) {
    if (page === "accounts")
      await recordSensitiveDenial(new AppError("FORBIDDEN"), context, "admin");
    logAuthRejection(authorization, "access_denied_requested", "admin-rsc");
    forbidden();
  }
  return { context, consoleSession: authorization.consoleSession };
}

export function getAdminWorkspaceAuthorization() {
  return authorizePage("workspace");
}

export async function getAdminPageContext(
  page: Exclude<keyof typeof pagePolicies, "workspace"> = "admin",
) {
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
