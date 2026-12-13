"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { LogOut, Plus, UserPlus } from "lucide-react";
import { Tabs } from "radix-ui";
import { toast } from "sonner";

import { type AdminOverview, adminOverviewOptions, logoutAdmin } from "@/entities/console-admin";

import { ApiError } from "@/shared/api/http-errors";
import { AppLogo } from "@/shared/ui/app-logo";
import { Button } from "@/shared/ui/button";
import { ListHeader } from "@/shared/ui/list-layout";

import { AdminDialog } from "./AdminDialog";
import { AdminTable } from "./AdminTable";

const sections = [
  ["members", "계정"],
  ["invitations", "초대 대기"],
  ["roles", "역할"],
] as const;

export function AdminAccounts() {
  const overview = useQuery(adminOverviewOptions());
  const [leaving, setLeaving] = useState(false);
  async function logout() {
    setLeaving(true);
    try {
      await logoutAdmin();
      window.location.replace("/admin-access");
    } catch {
      setLeaving(false);
      toast.error("로그아웃하지 못했습니다. 다시 시도해 주세요.");
    }
  }
  const status = overview.error instanceof ApiError ? overview.error.status : undefined;
  return (
    <div className="bg-background min-h-dvh font-sans">
      <header className="bg-sidebar text-sidebar-foreground">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-4 md:px-8">
          <div className="flex items-center gap-3">
            <AppLogo />
            <span className="text-sm font-medium">Console</span>
          </div>
          <Button variant="ghost" disabled={leaving} onClick={logout}>
            <LogOut aria-hidden="true" />
            로그아웃
          </Button>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 md:px-8 md:py-9">
        <ListHeader
          title="관리자 관리"
          description="관리자 초대와 역할 변경은 다단계 인증 후 15분 동안 가능합니다."
        />
        {overview.isError ? (
          <div role="alert" className="space-y-3 border-t py-6 text-sm">
            <p>
              {status === 403
                ? "슈퍼 관리자만 관리자 목록을 볼 수 있습니다."
                : status === 401
                  ? "로그인이 만료되었습니다. 다시 로그인해 주세요."
                  : "목록을 불러오지 못했습니다."}
            </p>
            {status === 401 || status === 403 ? (
              <Button asChild>
                <a href="/admin-access">다시 로그인</a>
              </Button>
            ) : (
              <Button variant="outline" onClick={() => void overview.refetch()}>
                다시 시도
              </Button>
            )}
          </div>
        ) : overview.data ? (
          <Overview data={overview.data} />
        ) : (
          <p role="status">관리자 목록을 불러오고 있습니다.</p>
        )}
      </main>
    </div>
  );
}

function Overview({ data }: { data: AdminOverview }) {
  return (
    <Tabs.Root defaultValue="members">
      <Tabs.List aria-label="관리자 관리" className="flex gap-5 border-b sm:gap-7">
        {sections.map(([key, label]) => (
          <Tabs.Trigger
            key={key}
            value={key}
            className="text-muted-foreground data-[state=active]:text-foreground data-[state=active]:border-foreground focus-visible:outline-ring -mb-px flex h-11 items-center gap-1.5 border-b-2 border-transparent text-sm font-medium focus-visible:outline-2"
          >
            {label}
            <span className="text-muted-foreground text-xs tabular-nums">{data[key].length}</span>
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      {sections.map(([key, label]) => (
        <Tabs.Content key={key} value={key} className="space-y-3 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-muted-foreground min-w-40 flex-1 text-sm">
              {key === "roles"
                ? "역할별로 홈 캐러셀 권한을 설정합니다."
                : key === "invitations"
                  ? "초대 만료 시각은 한국 시간 기준입니다."
                  : "슈퍼 관리자의 역할은 변경하거나 회수할 수 없습니다."}
            </p>
            {key === "roles" || !data.roles.length ? (
              <AdminDialog data={data} task={{ action: "createRole" }}>
                <Plus aria-hidden="true" />
                역할 만들기
              </AdminDialog>
            ) : (
              <AdminDialog data={data} task={{ action: "invite" }}>
                <UserPlus aria-hidden="true" />
                관리자 초대
              </AdminDialog>
            )}
          </div>
          {!data.roles.length && (
            <p className="text-sm">일반 관리자를 초대하려면 먼저 역할을 만들어 주세요.</p>
          )}
          <AdminTable section={key} label={label} data={data} />
        </Tabs.Content>
      ))}
    </Tabs.Root>
  );
}
