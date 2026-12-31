"use client";

import { useRef, useState } from "react";
import type { ConsoleQuerySource } from "@oioi-bwg/contracts/console-admin";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Tabs } from "radix-ui";

import { useSessionReview } from "@/features/auth";

import { adminOverviewOptions, getAccessRateLimitMessage } from "@/entities/console-admin";

import { getHttpErrorStatus } from "@/shared/api/http-errors";
import { Button } from "@/shared/ui/button";
import { ListHeader, ListTab, ListTabs } from "@/shared/ui/list-layout";

import { AdminCommandNotice, type CommandNotice } from "./AdminCommandNotice";
import { AdminDialog } from "./AdminDialog";
import { type AdminSection, AdminTable, type AdminTableState } from "./AdminTable";

const timing = "관리자 초대와 역할 변경은 다단계 인증 후 15분 동안 가능합니다.";
const sections = [
  ["members", "계정"],
  ["invitations", "초대 대기"],
  ["roles", "역할"],
] as const;

export function AdminAccounts() {
  const { revision, status } = useSessionReview();
  const [section, setSection] = useState("members");
  // 세션 재확인으로 목록과 캐시를 폐기해도 같은 화면의 재조회를 구별한다.
  const source = useRef<ConsoleQuerySource>("direct");
  function takeSource() {
    const current = source.current;
    source.current = "automatic";
    return current;
  }
  function markSource(value: ConsoleQuerySource) {
    source.current = value;
  }
  if (status === "checking" || (status === "background" && section !== "roles"))
    return (
      <p role="status" className="p-4">
        로그인 상태를 확인하고 있습니다.
      </p>
    );
  if (status === "failed") {
    return (
      <div role="alert" className="space-y-3 p-4 text-sm">
        <p>로그인 상태를 확인하지 못했습니다.</p>
        <Button variant="outline" onClick={() => window.location.reload()}>
          다시 시도
        </Button>
      </div>
    );
  }
  return (
    <AccountList
      key={revision}
      revision={revision}
      section={section}
      setSection={setSection}
      takeSource={takeSource}
      markSource={markSource}
    />
  );
}

function AccountList({
  revision,
  section,
  setSection,
  takeSource,
  markSource,
}: {
  revision: number;
  section: string;
  setSection: (value: string) => void;
  takeSource: () => ConsoleQuerySource;
  markSource: (value: ConsoleQuerySource) => void;
}) {
  const overview = useQuery(adminOverviewOptions(revision, takeSource));
  // 계정이나 권한을 다시 확인하면 목록과 함께 폐기한다. 식별자와 이메일은 보존하지 않는다.
  const [tables, setTables] = useState<Partial<Record<AdminSection, AdminTableState>>>({});
  const [notice, setNotice] = useState<CommandNotice | null>(null);
  function refresh() {
    markSource(overview.isError ? "retry" : "direct");
    void overview.refetch();
  }
  const status = getHttpErrorStatus(overview.error);
  const data = overview.isError ? undefined : overview.data;
  const createRole = section === "roles" || !data?.roles.length;
  return (
    <section className="min-w-0 space-y-3 p-4 md:space-y-4 md:px-5">
      <ListHeader
        title="관리자 계정"
        compactOnMobile
        description={timing}
        action={
          data && (
            <AdminDialog
              data={data}
              task={{ action: createRole ? "createRole" : "invite" }}
              onResult={setNotice}
            >
              {createRole ? "역할 만들기" : "관리자 초대"}
            </AdminDialog>
          )
        }
      />
      <p className="text-muted-foreground text-sm md:hidden">{timing}</p>
      {notice && (
        <AdminCommandNotice
          notice={notice}
          refresh={data ? refresh : undefined}
          refreshing={overview.isFetching}
          dismiss={() => setNotice(null)}
        />
      )}
      {overview.isError ? (
        <div role="alert" className="space-y-3 border-t py-6 text-sm">
          <p>
            {status === 403
              ? "슈퍼 관리자만 관리자 목록을 볼 수 있습니다."
              : status === 401
                ? "로그인이 만료되었습니다. 다시 로그인해 주세요."
                : (getAccessRateLimitMessage(overview.error) ?? "목록을 불러오지 못했습니다.")}
          </p>
          {status === 403 ? (
            <Button asChild>
              <Link href="/" prefetch={false}>
                콘솔 첫 화면으로
              </Link>
            </Button>
          ) : status === 401 ? (
            <Button asChild>
              <a href="/admin-access">다시 로그인</a>
            </Button>
          ) : (
            <Button variant="outline" onClick={refresh} disabled={overview.isFetching}>
              다시 시도
            </Button>
          )}
        </div>
      ) : data ? (
        <Tabs.Root value={section} onValueChange={setSection} className="space-y-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <ListTabs aria-label="관리자 계정">
              {sections.map(([key, label]) => (
                <ListTab key={key} value={key} className="max-sm:gap-1.5 max-sm:px-2">
                  {label}
                  <span className="text-muted-foreground text-xs tabular-nums">
                    {data[key].length}
                  </span>
                </ListTab>
              ))}
            </ListTabs>
            <p className="text-muted-foreground text-sm">
              {!data.roles.length && section !== "roles"
                ? "관리자를 초대하려면 먼저 역할을 만들어 주세요."
                : section === "roles"
                  ? "역할별로 홈 이미지와 파형 작업 권한을 설정합니다."
                  : section === "invitations"
                    ? "초대 만료 시각은 한국 시간 기준입니다."
                    : "슈퍼 관리자의 역할은 변경하거나 회수할 수 없습니다."}
            </p>
          </div>
          {sections.map(([key, label]) => (
            <Tabs.Content key={key} value={key} className="focus-visible:outline-ring min-w-0">
              <AdminTable
                onResult={setNotice}
                section={key}
                label={label}
                data={data}
                state={tables[key]}
                onChange={(next) => setTables((previous) => ({ ...previous, [key]: next }))}
              />
            </Tabs.Content>
          ))}
        </Tabs.Root>
      ) : (
        <p role="status">관리자 목록을 불러오고 있습니다.</p>
      )}
    </section>
  );
}
