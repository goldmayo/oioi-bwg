import { type ReactNode, useMemo } from "react";
import { DataTable } from "@oioi-bwg/ui/data-table";
import { ShieldCheck } from "lucide-react";

import type { AdminOverview } from "@/entities/console-admin";

import { useMediaQuery } from "@/shared/model/useMediaQuery";
import {
  AppDataTable,
  createAppColumnHelper,
  dataTableComponents,
  useAppTable,
} from "@/shared/ui/data-table";

import { AdminDialog } from "./AdminDialog";

const expiry = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const permission = { read: "홈 캐러셀 조회", update: "초안 저장", upload: "이미지 업로드" };
type Entry = { id: string; name: string; detail: string; expiresAt?: string; actions: ReactNode };
const column = createAppColumnHelper<Entry>();
type Section = "members" | "roles" | "invitations";

function entries(section: Section, data: AdminOverview): Entry[] {
  if (section === "roles")
    return data.roles.map((role) => {
      const inUse =
        data.members.some((item) => item.role === role.role) ||
        data.invitations.some((item) => item.role === role.role);
      return {
        id: role.id,
        name: role.role,
        detail: [
          ...role.actions.map((action) => permission[action]),
          ...(role.operator ? ["파형 조회·등록"] : []),
        ].join(" · "),
        actions: (
          <>
            <AdminDialog data={data} task={{ action: "updateRole", role }}>
              수정
            </AdminDialog>
            {inUse ? (
              <span
                title="계정 또는 초대에 연결된 역할입니다."
                className="text-muted-foreground px-2 text-xs"
              >
                사용 중
              </span>
            ) : (
              <AdminDialog data={data} task={{ action: "deleteRole", role }}>
                삭제
              </AdminDialog>
            )}
          </>
        ),
      };
    });
  if (section === "invitations")
    return data.invitations.map((invitation) => ({
      id: invitation.id,
      name: invitation.email,
      detail: invitation.role,
      expiresAt: expiry.format(new Date(invitation.expiresAt)),
      actions: (
        <>
          <AdminDialog data={data} task={{ action: "resend", invitation }}>
            재발송
          </AdminDialog>
          <AdminDialog data={data} task={{ action: "cancel", invitation }}>
            취소
          </AdminDialog>
        </>
      ),
    }));
  return data.members.map((member) => {
    const locked = member.role === "super_admin" || member.role === "owner";
    return {
      id: member.userId,
      name: member.email,
      detail: locked ? "슈퍼 관리자" : (member.role ?? "역할 회수됨"),
      actions: locked ? (
        <span className="text-muted-foreground inline-flex items-center gap-1.5 text-sm">
          <ShieldCheck aria-hidden="true" className="size-4" />
          보호됨
        </span>
      ) : (
        <>
          {data.roles.some((role) => role.role !== member.role) && (
            <AdminDialog data={data} task={{ action: "assign", member }}>
              {member.role ? "변경" : "재배정"}
            </AdminDialog>
          )}
          {member.role && (
            <AdminDialog data={data} task={{ action: "revoke", member }}>
              회수
            </AdminDialog>
          )}
        </>
      ),
    };
  });
}

export function AdminTable({
  section,
  label,
  data,
}: {
  section: Section;
  label: string;
  data: AdminOverview;
}) {
  "use no memo";
  const wide = useMediaQuery("(min-width: 768px)");
  const narrow = useMediaQuery("(max-width: 359px)");
  const rows = useMemo(() => entries(section, data), [section, data]);
  const columns = useMemo(
    () =>
      column.columns([
        column.accessor("name", {
          header: section === "roles" ? "역할 이름" : "이메일",
          size: wide ? 278 : narrow ? 146 : 185,
          cell: ({ row: { original: item } }) => (
            <div className="py-2 whitespace-normal">
              <span className="block text-sm font-medium [overflow-wrap:anywhere]">
                {item.name}
                {section !== "roles" && (
                  <span className="text-muted-foreground ml-2 inline-block font-mono text-xs">
                    #{item.id.slice(-8)}
                  </span>
                )}
              </span>
              {!wide && (
                <span className="text-muted-foreground block text-xs [overflow-wrap:anywhere] break-keep">
                  {item.detail}
                  {item.expiresAt && <span className="block">{item.expiresAt}</span>}
                </span>
              )}
            </div>
          ),
        }),
        column.accessor("detail", {
          header:
            section === "roles"
              ? "허용한 작업"
              : section === "members"
                ? "역할"
                : "역할 · 만료 시간",
          size: 344,
          cell: ({ row }) => (
            <span className="block py-2 [overflow-wrap:anywhere] whitespace-normal">
              {row.original.detail}
              {row.original.expiresAt && " · " + row.original.expiresAt}
            </span>
          ),
        }),
        column.display({
          id: "actions",
          header: "관리",
          size: 136,
          enableResizing: false,
          meta: { align: "end" },
          cell: ({ row }) => (
            <div className="flex items-center justify-end gap-1">{row.original.actions}</div>
          ),
        }),
      ]),
    [section, wide, narrow],
  );
  const table = useAppTable({
    columns,
    data: rows,
    getRowId: (item) => item.id,
    enableRowSelection: false,
    state: { columnVisibility: { detail: wide } },
  });
  return (
    <DataTable.Root table={table} components={dataTableComponents}>
      <AppDataTable caption={label + " 목록"}>
        <DataTable.Header />
        <DataTable.Body
          emptyState={
            <span>
              {section === "invitations"
                ? "대기 중인 초대가 없습니다."
                : section === "roles"
                  ? "등록된 역할이 없습니다."
                  : "등록된 관리자가 없습니다."}
            </span>
          }
        />
      </AppDataTable>
      {rows.length > 10 && (
        <DataTable.Pagination label={label + " 목록 페이지"} pageSizes={[10, 20, 50]} />
      )}
    </DataTable.Root>
  );
}
