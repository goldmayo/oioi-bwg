"use client";

import { useRef, useState } from "react";
import type { ConsoleQuerySource } from "@oioi-bwg/contracts/console-admin";
import { type AuditQuery, auditScopeSchema } from "@oioi-bwg/contracts/console-audit";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";

import { useSessionReview } from "@/features/auth";

import { auditPageOptions } from "@/entities/console-admin";

import { ApiError } from "@/shared/api/http-errors";
import { Button } from "@/shared/ui/button";
import { ListHeader } from "@/shared/ui/list-layout";

import { scopeNames } from "../_model/labels";

import { AuditRows } from "./AuditRows";

const description =
  "현재 조직과 공용 콘텐츠의 기록을 최신순으로 표시합니다. 시각은 한국 표준시 기준입니다.";
type Scope = AuditQuery["scope"];

export function AuditHistory() {
  const { status, revision } = useSessionReview();
  const [scope, setScope] = useState<Scope>("all");
  const [includeReads, setIncludeReads] = useState(false);
  const source = useRef<ConsoleQuerySource>("direct");
  function takeSource() {
    const current = source.current;
    source.current = "automatic";
    return current;
  }
  function mark(value: ConsoleQuerySource) {
    source.current = value;
  }
  // 확인 중에는 조건만 남긴다. 이전 응답과 상세·페이지 커서는 재사용하지 않는다.
  if (status === "failed")
    return (
      <div role="alert" className="space-y-3 p-4 text-sm">
        <p>로그인 상태를 확인하지 못했습니다.</p>
        <Button variant="outline" onClick={() => window.location.reload()}>
          다시 시도
        </Button>
      </div>
    );
  if (status !== "ready")
    return (
      <p className="p-4 text-sm" role="status">
        로그인 상태를 확인하고 있습니다.
      </p>
    );
  return (
    <HistoryPage
      key={revision}
      revision={revision}
      scope={scope}
      setScope={setScope}
      includeReads={includeReads}
      setIncludeReads={setIncludeReads}
      mark={mark}
      takeSource={takeSource}
    />
  );
}

interface PageProps {
  revision: number;
  scope: Scope;
  setScope: (value: Scope) => void;
  includeReads: boolean;
  setIncludeReads: (value: boolean) => void;
  mark: (source: ConsoleQuerySource) => void;
  takeSource: () => ConsoleQuerySource;
}

function HistoryPage({
  revision,
  scope,
  setScope,
  mark,
  takeSource,
  includeReads,
  setIncludeReads,
}: PageProps) {
  const [cursors, setCursors] = useState<string[]>([]);
  const cursor = cursors.at(-1);
  const top = useRef<HTMLDivElement>(null);
  const canIncludeReads = scope === "all" || scope === "access";
  const page = useQuery(
    auditPageOptions(revision, scope, cursor, canIncludeReads && includeReads, takeSource),
  );
  const data = page.isError ? undefined : page.data;
  function changePage(next: string[]) {
    mark("direct");
    setCursors(next);
    top.current?.focus();
  }
  function reload() {
    mark(page.isError ? "retry" : "direct");
    if (cursor && !page.isError) setCursors([]);
    else void page.refetch();
  }
  return (
    <section className="min-w-0 space-y-3 p-4 md:space-y-4 md:px-5">
      <ListHeader
        title="감사 이력"
        compactOnMobile
        description={description}
        action={
          <Button variant="outline" disabled={page.isFetching || page.isError} onClick={reload}>
            <RefreshCw
              aria-hidden
              className={page.isFetching ? "motion-safe:animate-spin" : undefined}
            />
            새로고침
          </Button>
        }
      />
      <p className="text-muted-foreground text-sm leading-5 md:hidden">{description}</p>
      <div className="flex flex-wrap items-center justify-between gap-x-4 border-b">
        <div role="group" aria-label="조회 범위" className="flex flex-wrap gap-1">
          {auditScopeSchema.options.map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={value === scope}
              className="text-muted-foreground hover:text-foreground focus-visible:outline-ring aria-pressed:border-foreground aria-pressed:text-foreground min-h-11 border-b-2 border-transparent px-2 text-sm font-medium focus-visible:outline-2 aria-pressed:font-semibold md:px-4"
              onClick={() => {
                if (scope !== value) {
                  mark("direct");
                  setCursors([]);
                  setScope(value);
                }
              }}
            >
              {scopeNames[value]}
            </button>
          ))}
        </div>
        {canIncludeReads && (
          <label className="text-muted-foreground flex min-h-11 cursor-pointer items-center gap-2 px-2 text-sm">
            <input
              type="checkbox"
              className="accent-foreground size-4"
              checked={includeReads}
              onChange={(event) => {
                mark("direct");
                setCursors([]);
                setIncludeReads(event.target.checked);
              }}
            />
            감사 조회 기록 포함
          </label>
        )}
      </div>
      <div
        ref={top}
        tabIndex={-1}
        aria-label={scopeNames[scope] + " " + (cursors.length + 1) + "페이지"}
        aria-busy={page.isFetching}
        className="scroll-mt-16 outline-none"
      >
        {page.isError ? (
          <ReadError error={page.error} retry={reload} />
        ) : data ? (
          <AuditRows key={scope + ":" + cursors.length} items={data.items} />
        ) : (
          <p role="status" className="text-muted-foreground py-10 text-center text-sm">
            감사 이력을 불러오고 있습니다.
          </p>
        )}
      </div>
      {data && (cursor || data.nextCursor) && (
        <div className="flex items-center justify-end gap-3">
          <Button
            variant="outline"
            disabled={!cursor || page.isFetching}
            onClick={() => changePage(cursors.slice(0, -1))}
          >
            이전
          </Button>
          <span className="text-muted-foreground text-sm tabular-nums" aria-live="polite">
            {cursors.length + 1}페이지
          </span>
          <Button
            variant="outline"
            disabled={!data.nextCursor || page.isFetching}
            onClick={() => {
              if (data.nextCursor) changePage([...cursors, data.nextCursor]);
            }}
          >
            다음
          </Button>
        </div>
      )}
      <p className="text-muted-foreground text-xs leading-5">
        조회 요청도 이력에 남습니다. 조직을 확인할 수 없는 계정·인증·연결 기록은 표시하지 않습니다.
      </p>
    </section>
  );
}

function ReadError({ error, retry }: { error: unknown; retry: () => void }) {
  const status = error instanceof ApiError ? error.status : undefined;
  const denied = status === 403 || status === 401;
  return (
    <div role="alert" className="space-y-3 py-6 text-sm">
      <p>
        {status === 403
          ? "슈퍼관리자만 감사 이력을 볼 수 있습니다."
          : status === 401
            ? "로그인이 만료되었습니다."
            : "감사 이력을 불러오지 못했습니다."}
      </p>
      {denied ? (
        <Button asChild variant="outline">
          <a href="/admin-access">다시 로그인</a>
        </Button>
      ) : (
        <Button variant="outline" onClick={retry}>
          다시 시도
        </Button>
      )}
    </div>
  );
}
