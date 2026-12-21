"use client";

import { useCallback, useState } from "react";
import { consolePolicy } from "@oioi-bwg/authorization";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { ApiError } from "@/shared/api/http-errors";

import { authAbilityQueries } from "../api/queries";
import { authAbilityQueryKeys } from "../api/query-keys";
import { createClientAbility } from "../lib/ability";

const initialMessage = "로그인이 필요합니다. 작성 중인 내용은 이 화면에 유지됩니다.";
type AccessRejection = "UNAUTHENTICATED" | "FORBIDDEN";

/** Console 관리 작업의 재인증 UX를 소유하며 서버 인가를 대체하지 않는다. */
export function useAdminReauthentication() {
  const queryClient = useQueryClient();
  // 세션 경계가 포커스 복귀 등으로 만료를 먼저 감지해도 폼에서 복구할 수 있어야 한다.
  const { data: session } = useQuery({ ...authAbilityQueries.current(), enabled: false });
  const [rejected, setRejected] = useState(false);
  const [message, setMessage] = useState(initialMessage);
  const handleRejection = useCallback(
    (code: AccessRejection, source: "http" | "action") => {
      const queryKey = authAbilityQueryKeys.ability();
      if (code === "UNAUTHENTICATED") {
        setRejected(true);
        queryClient.setQueryData(queryKey, { accountId: null, rules: [] });
      }
      // HTTP는 세션 경계가 시작한 조회를 공유한다. Server Action은 거절 전의 조회를 교체한다.
      void queryClient.invalidateQueries({ queryKey }, { cancelRefetch: source === "action" });
    },
    [queryClient],
  );
  const handleMutationError = useCallback(
    (error: unknown) => {
      if (!(error instanceof ApiError)) return;
      if (error.status === 401) handleRejection("UNAUTHENTICATED", "http");
      if (error.status === 403) handleRejection("FORBIDDEN", "http");
    },
    [handleRejection],
  );
  const handleActionRejection = useCallback(
    (code: AccessRejection) => handleRejection(code, "action"),
    [handleRejection],
  );
  const checkAuthentication = useCallback(async () => {
    try {
      const data = await queryClient.fetchQuery({ ...authAbilityQueries.current(), staleTime: 0 });
      if (consolePolicy.canManage(createClientAbility(data.rules))) {
        setRejected(false);
        setMessage(initialMessage);
      } else {
        setMessage("관리자 로그인이 확인되지 않았습니다. 계정 상태와 권한을 확인해주세요.");
      }
    } catch {
      setMessage("로그인 상태를 확인하지 못했습니다. 잠시 후 다시 시도해주세요.");
    }
  }, [queryClient]);
  return {
    requiresReauthentication: rejected || session?.accountId === null,
    handleMutationError,
    handleActionRejection,
    checkAuthentication,
    message,
  };
}
