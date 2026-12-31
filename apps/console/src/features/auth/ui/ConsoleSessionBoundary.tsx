"use client";

import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import type { ConsoleAbilityResponse } from "@oioi-bwg/contracts/authorization";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";

import { onSessionChange } from "@/entities/console-admin";

import { onAccessDenied } from "@/shared/api/http-client";
import { getHttpErrorStatus } from "@/shared/api/http-errors";
import { createQueryClient } from "@/shared/api/query/query-client";

import { abilityPath } from "../api/api";
import { authAbilityQueries } from "../api/queries";

type Props = {
  initial: ConsoleAbilityResponse;
  linked: boolean;
  children: ReactNode;
};

// 민감한 화면만 전환 중 폐기한다. 일반 편집기의 동일 계정 재인증 초안은 유지한다.
type SessionReviewState = {
  revision: number;
  status: "checking" | "background" | "failed" | "ready";
};
const SessionReview = createContext<SessionReviewState>({ revision: 0, status: "checking" });

export function useSessionReview() {
  return useContext(SessionReview);
}

function denied(error: unknown) {
  const status = getHttpErrorStatus(error);
  return status === 401 || status === 403;
}

// 관리 화면을 벗어나면 이 계정의 조회 캐시와 폼을 다시 사용하지 않는다.
export function ConsoleSessionBoundary(props: Props) {
  return <Session key={JSON.stringify([props.linked, props.initial])} {...props} />;
}

function Session(props: Props) {
  const [client] = useState(() =>
    createQueryClient({ onMutationError: (message) => toast.error(message) }),
  );
  // 캐시를 먼저 비우면 아직 구독 중인 화면이 이전 initialData로 다시 열릴 수 있다.
  // 이 세션의 구독과 폼이 모두 해제된 뒤에만 캐시를 비우고 서버로 돌아간다.
  const [discarded, setDiscarded] = useState(false);
  const discard = useCallback(() => setDiscarded(true), []);
  useEffect(() => {
    if (!discarded) return;
    client.clear();
    window.location.reload();
  }, [client, discarded]);
  if (discarded) return null;
  return (
    <QueryClientProvider client={client}>
      <SessionCheck {...props} onDiscard={discard} />
    </QueryClientProvider>
  );
}

function SessionCheck({ initial, linked, children, onDiscard }: Props & { onDiscard: () => void }) {
  const [review, setReview] = useState<SessionReviewState>({ revision: 0, status: "ready" });
  const { data, error, refetch } = useQuery({
    ...authAbilityQueries.current(),
    initialData: initial,
    refetchOnWindowFocus: false,
    retry: false,
  });
  // 기존 Auth.js 화면은 세션 만료 시 같은 사용자가 재인증할 때까지 초안을 유지한다.
  const expired = data.accountId === null;
  const changed = expired
    ? linked
    : data.accountId !== initial.accountId ||
      JSON.stringify(data.rules) !== JSON.stringify(initial.rules);
  const discard = changed || denied(error);
  useEffect(() => {
    if (discard) onDiscard();
  }, [discard, onDiscard]);

  useEffect(() => {
    let pending: "checking" | "background" | undefined;
    let attempt = 0;
    let away = false;
    function check(reason: "checking" | "background") {
      // 세션 전환 이전부터 진행 중이던 요청은 새 쿠키로 재검증한 결과를 대신할 수 없다.
      const current = ++attempt;
      const status = pending === "checking" ? pending : reason;
      pending = status;
      setReview((previous) => ({ ...previous, status }));
      void refetch().then(() => {
        if (away || attempt !== current) return;
        pending = undefined;
        setReview(({ revision }) => ({
          revision: status === "checking" ? revision + 1 : revision,
          status: document.hidden ? "background" : "ready",
        }));
      });
    }
    function leave() {
      away = true;
      setReview((previous) => ({ ...previous, status: "checking" }));
    }
    function focus() {
      if (away || pending === "checking") return;
      if (document.hidden) setReview((previous) => ({ ...previous, status: "background" }));
      else check("background");
    }
    function restore(event: PageTransitionEvent) {
      if (!event.persisted) return;
      away = false;
      check("checking");
    }
    const stopSessionCheck = onSessionChange(() => check("checking"));
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", restore);
    document.addEventListener("visibilitychange", focus);
    const unsubscribe = onAccessDenied((path) => {
      // 거절된 목록을 자동으로 다시 요청하면 403 → 재검증이 반복된다.
      if (path === abilityPath) return;
      if (pending) check(pending);
      else void refetch();
    });
    return () => {
      away = true;
      stopSessionCheck?.();
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", restore);
      document.removeEventListener("visibilitychange", focus);
      unsubscribe();
    };
  }, [refetch]);
  if (discard) return null;
  return (
    <SessionReview.Provider value={expired || error ? { ...review, status: "failed" } : review}>
      {children}
    </SessionReview.Provider>
  );
}
