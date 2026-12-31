import { type ReactNode, useMemo } from "react";
import { SYSTEM_ROLE } from "@oioi-bwg/contracts/authorization";
import { DataTable } from "@oioi-bwg/ui/data-table";
import type { PaginationState, SortingState } from "@tanstack/react-table";
import { ShieldCheck } from "lucide-react";

import type { AdminOverview } from "@/entities/console-admin";

import { useMediaQuery } from "@/shared/model/useMediaQuery";
import {
  AppDataTable,
  createAppColumnHelper,
  dataTableComponents,
  useAppTable,
} from "@/shared/ui/data-table";

import { describePermission } from "../_model/role-permission";

import type { CommandNotice } from "./AdminCommandNotice";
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
type Entry = { id: string; name: string; detail: string; expiresAt?: string; actions: ReactNode };
const column = createAppColumnHelper<Entry>();
export type AdminSection = keyof AdminOverview;
export type AdminTableState = { pagination: PaginationState; sorting: SortingState };
const initialState: AdminTableState = { pagination: { pageIndex: 0, pageSize: 10 }, sorting: [] };

function entries(
  section: AdminSection,
  data: AdminOverview,
  onResult: (result: CommandNotice | null) => void,
): Entry[] {
  if (section === "roles")
    return data.roles.map((role) => {
      const inUse =
        data.members.some((item) => item.role === role.role) ||
        data.invitations.some((item) => item.role === role.role);
      return {
        id: role.id,
        name: role.role,
        detail: describePermission(role.permission),
        actions: (
          <>
            <AdminDialog data={data} task={{ action: "updateRole", role }} onResult={onResult}>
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
              <AdminDialog data={data} task={{ action: "deleteRole", role }} onResult={onResult}>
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
          <AdminDialog data={data} task={{ action: "resend", invitation }} onResult={onResult}>
            재발송
          </AdminDialog>
          <AdminDialog data={data} task={{ action: "cancel", invitation }} onResult={onResult}>
            취소
          </AdminDialog>
        </>
      ),
    }));
  return data.members.map((member) => {
    const locked = member.role === SYSTEM_ROLE.SUPER_ADMIN || member.role === SYSTEM_ROLE.OWNER;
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
            <AdminDialog data={data} task={{ action: "assign", member }} onResult={onResult}>
              {member.role ? "변경" : "재배정"}
            </AdminDialog>
          )}
          {member.role && (
            <AdminDialog data={data} task={{ action: "revoke", member }} onResult={onResult}>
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
  state = initialState,
  onChange,
  onResult,
}: {
  section: AdminSection;
  label: string;
  data: AdminOverview;
  state?: AdminTableState;
  onChange: (next: AdminTableState) => void;
  onResult: (result: CommandNotice | null) => void;
}) {
  "use no memo";
  const wide = useMediaQuery("(min-width: 920px)");
  const rows = useMemo(() => entries(section, data, onResult), [section, data, onResult]);
  const {
    sorting,
    pagination: { pageIndex, pageSize },
  } = state;
  const lastPage = Math.max(0, Math.ceil(rows.length / pageSize) - 1);
  const pagination = { pageIndex: Math.min(pageIndex, lastPage), pageSize };
  const columns = useMemo(
    () =>
      column.columns([
        column.accessor("name", {
          header: section === "roles" ? "역할 이름" : "이메일",
          size: wide ? 278 : 144,
          minSize: 144,
          ...(!wide && { maxSize: 144 }),
          enableResizing: wide,
          cell: ({ row: { original: item } }) => (
            <div className="py-2 whitespace-normal">
              <span className="block text-sm font-semibold [overflow-wrap:anywhere]">
                {item.name}
                {section !== "roles" && (
                  <span className="text-muted-foreground block font-mono text-xs font-normal">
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
          size: 244,
          enableResizing: false,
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
          size: wide ? 152 : 136,
          enableResizing: false,
          meta: { align: "end" },
          cell: ({ row }) => (
            <div className="flex items-center justify-end gap-1">{row.original.actions}</div>
          ),
        }),
      ]),
    [section, wide],
  );
  const table = useAppTable({
    columns,
    data: rows,
    getRowId: (item) => item.id,
    enableRowSelection: false,
    autoResetPageIndex: false,
    state: { columnVisibility: { detail: wide }, pagination, sorting },
    onPaginationChange: (update) =>
      onChange({ sorting, pagination: typeof update === "function" ? update(pagination) : update }),
    onSortingChange: (update) =>
      onChange({
        sorting: typeof update === "function" ? update(sorting) : update,
        pagination: { pageSize, pageIndex: 0 },
      }),
  });
  return (
    <DataTable.Root table={table} components={dataTableComponents}>
      <AppDataTable caption={label + " 목록"} fillWidth={wide ? "detail" : "name"}>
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
        <div className="mt-3">
          <DataTable.Pagination label={label + " 목록 페이지"} pageSizes={[10, 20, 50]} />
        </div>
      )}
    </DataTable.Root>
  );
}
