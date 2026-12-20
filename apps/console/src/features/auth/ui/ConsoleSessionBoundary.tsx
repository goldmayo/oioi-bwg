"use client";

import { type ReactNode, useEffect, useState } from "react";
import type { ConsoleAbilityResponse } from "@oioi-bwg/contracts/authorization";
import { QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { onAccessDenied } from "@/shared/api/http-client";
import { ApiError } from "@/shared/api/http-errors";
import { createQueryClient } from "@/shared/api/query/query-client";

import { authAbilityQueries } from "../api/queries";

type Props = {
  initial: ConsoleAbilityResponse;
  linked: boolean;
  children: ReactNode;
};

function denied(error: unknown) {
  return error instanceof ApiError && (error.status === 401 || error.status === 403);
}

// 관리 화면을 벗어나면 이 계정의 조회 캐시와 폼을 다시 사용하지 않는다.
export function ConsoleSessionBoundary(props: Props) {
  return <Session key={JSON.stringify(props.initial)} {...props} />;
}

function Session(props: Props) {
  const [client] = useState(() =>
    createQueryClient({ onMutationError: (message) => toast.error(message) }),
  );
  return (
    <QueryClientProvider client={client}>
      <SessionCheck {...props} />
    </QueryClientProvider>
  );
}

function SessionCheck({ initial, linked, children }: Props) {
  const client = useQueryClient();
  const { data, error, refetch } = useQuery({
    ...authAbilityQueries.current(),
    initialData: initial,
    refetchOnWindowFocus: "always",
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
    if (!discard) return;
    client.clear();
    window.location.reload();
  }, [client, discard]);

  useEffect(() => {
    function check() {
      void refetch({ cancelRefetch: false });
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) check();
    }
    const channel =
      typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("console-session");
    channel?.addEventListener("message", check);
    window.addEventListener("pageshow", restore);
    const unsubscribe = onAccessDenied(check);
    return () => {
      channel?.close();
      window.removeEventListener("pageshow", restore);
      unsubscribe();
    };
  }, [refetch]);
  return discard ? null : children;
}
