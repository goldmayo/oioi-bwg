import { consoleAbilityResponseSchema } from "@oioi-bwg/contracts/authorization";
import { requireOperatorApproval } from "@oioi-bwg/server/services/operator-auth-service";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { ConsoleSessionBoundary } from "@/features/auth";

import { getWorkspaceHome, rethrowAdminPageError } from "@/server/auth/admin-page-context";
import { getRequestAuthorization } from "@/server/auth/request-context";

import { getConsoleSessionConfig, isConsoleOperatorEnabled } from "@/shared/config/console-runtime";

import { OperatorConnectForm } from "./_ui/operator-connect-form";

export default async function OperatorConnectPage() {
  // 기본 비활성 빌드의 404를 정적으로 고정하지 않고 요청 시점의 설정을 평가한다.
  await connection();
  if (!isConsoleOperatorEnabled()) notFound();
  const auth = await getRequestAuthorization().catch(rethrowAdminPageError);
  if (!auth.context.user || !auth.mfaVersion)
    redirect(
      getConsoleSessionConfig() ? "/admin-access?next=operator" : "/admin-login?next=operator",
    );
  const { ability } = auth.context;
  await requireOperatorApproval(auth.context).catch((error: unknown) =>
    rethrowAdminPageError(error, auth),
  );
  return (
    <ConsoleSessionBoundary
      initial={consoleAbilityResponseSchema.parse({
        accountId: auth.context.user.id,
        rules: ability.rules,
      })}
      linked={!!auth.consoleSession}
    >
      <main className="bg-background flex min-h-screen items-center justify-center p-4">
        <OperatorConnectForm linked={!!auth.consoleSession} returnTo={getWorkspaceHome(ability)} />
      </main>
    </ConsoleSessionBoundary>
  );
}
