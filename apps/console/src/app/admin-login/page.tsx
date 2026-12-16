import { redirect } from "next/navigation";

import { LazyLoginForm } from "@/features/auth";

import { rethrowAdminPageError } from "@/server/auth/admin-page-context";
import { getRequestContext } from "@/server/auth/request-context";

import {
  getConsoleAuthMode,
  isConsoleMfaEnrollmentEnabled,
  isConsoleOperatorEnabled,
} from "@/shared/config/console-runtime";

/**
 * 관리자 전용 로그인 진입점이다. 인증 후 관리 화면 또는 고정된 CLI 승인 화면으로 보낸다.
 */
export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string | string[]; next?: string | string[] }>;
}) {
  const { code, next } = await searchParams;
  const { mode } = getConsoleAuthMode();
  if (mode === "disabled") {
    return (
      <main className="bg-background text-foreground flex min-h-screen items-center justify-center p-4">
        <p role="status">관리자 로그인 점검 중입니다. 잠시 후 다시 시도해 주세요.</p>
      </main>
    );
  }
  const destination = next === "operator" && isConsoleOperatorEnabled() ? "operator" : "admin";
  const context = await getRequestContext().catch(rethrowAdminPageError);
  if (mode === "better-auth") {
    if (context.user) redirect(destination === "operator" ? "/operator-connect" : "/");
    redirect(destination === "operator" ? "/admin-access?next=operator" : "/admin-access");
  }
  if (context.user) redirect(destination === "operator" ? "/operator-connect" : "/admin");

  return (
    <main className="bg-background flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-md">
        <LazyLoginForm
          enrollmentEnabled={isConsoleMfaEnrollmentEnabled()}
          initialRateLimited={code === "rate_limited"}
          destination={destination}
        />
      </div>
    </main>
  );
}
