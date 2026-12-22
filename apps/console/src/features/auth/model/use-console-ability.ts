"use client";

import { useMemo } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";

import { authAbilityQueries } from "../api/queries";
import { createClientAbility } from "../lib/ability";

/** 캐시에는 서버 DTO만 보관하고 화면의 CASL 인스턴스는 규칙이 바뀔 때 다시 만든다. */
export function useConsoleAbility() {
  const { data } = useSuspenseQuery(authAbilityQueries.current());
  return useMemo(() => createClientAbility(data.rules), [data.rules]);
}
