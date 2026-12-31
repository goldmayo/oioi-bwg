import "client-only";

import {
  type AdminAccess,
  type AdminCommand,
  adminCommandResultSchema,
  adminOverviewSchema,
  type ConsoleQuerySource,
  enrollmentSchema,
  recoverySetupSchema,
} from "@oioi-bwg/contracts/console-admin";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";

import { http } from "@/shared/api/http-client";
import { isMutationOutcomeUnknown, parseClientResponse } from "@/shared/api/http-errors";

const access = "/api/admin/access";
const accounts = "/api/admin/accounts";
const queryKey = ["console-admin", "overview"] as const;

export async function beginEnrollment(token: string) {
  return parseClientResponse(
    enrollmentSchema,
    await http.post(access, { json: { action: "enroll", token } }),
  );
}

type Credentials<A extends AdminAccess["action"]> = Omit<
  Extract<AdminAccess, { action: A }>,
  "action"
>;
export const finishEnrollment = (input: Credentials<"complete">) =>
  http.postVoid(access, { json: { ...input, action: "complete" } });
export async function beginMfaRecovery(input: Credentials<"recover">, signal: AbortSignal) {
  return parseClientResponse(
    recoverySetupSchema,
    await http.post(access, { json: { ...input, action: "recover" }, signal }),
  );
}
export const replaceMfa = (input: Credentials<"replaceMfa">, signal: AbortSignal) =>
  http.postVoid(access, { json: { ...input, action: "replaceMfa" }, signal });
export const beginAdminLogin = (input: Credentials<"login">) =>
  http.postVoid(access, { json: { ...input, action: "login" } });
const sessionChannel = "console-session";
export function onSessionChange(check: () => void) {
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel(sessionChannel);
  channel.addEventListener("message", check);
  return () => channel.close();
}
export function announceSessionChange() {
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel(sessionChannel);
  channel.postMessage("changed");
  channel.close();
}
export async function finishAdminLogin(otp: string) {
  await http.postVoid(access, { json: { action: "verify", otp } });
  announceSessionChange();
}
export async function logoutAdmin() {
  try {
    await http.postVoid(access, { json: { action: "logout" } });
  } catch (error) {
    // 서버에서 이미 종료됐을 수 있다. 다른 탭도 세션을 다시 확인하되 로그아웃을 재전송하지 않는다.
    if (isMutationOutcomeUnknown(error)) announceSessionChange();
    throw error;
  }
  announceSessionChange();
}

export function adminOverviewOptions(revision: number, nextSource: () => ConsoleQuerySource) {
  return queryOptions({
    queryKey: [...queryKey, revision] as const,
    queryFn: async ({ signal }) =>
      parseClientResponse(
        adminOverviewSchema,
        await http.get(accounts, {
          signal,
          cache: "no-store",
          headers: { "X-Console-Query-Source": nextSource() },
        }),
      ),
    // 탭 복귀 시 세션 확인이 끝난 뒤 새 키로 한 번만 조회한다.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
}

export function useAdminCommand() {
  const client = useQueryClient();
  return useMutation({
    // 연결 복구 후 다른 세션에서 이전 초대를 발송하지 않는다.
    networkMode: "always",
    mutationFn: async (input: AdminCommand) =>
      parseClientResponse(
        adminCommandResultSchema,
        await http.post(accounts, { json: input, timeout: 30000 }),
      ),
    gcTime: 0,
    meta: { skipGlobalError: true },
    onSuccess: () => client.invalidateQueries({ queryKey }),
  });
}
