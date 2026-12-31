"use client";
import { consolePolicy } from "@oioi-bwg/authorization";
import { Plus } from "lucide-react";

import {
  AdminReauthenticationNotice,
  useAdminReauthentication,
  useConsoleAbility,
} from "@/features/auth";

import { ApiError, ClientTransportError } from "@/shared/api/http-errors";
import { adminLinks } from "@/shared/config/admin-routes";
import { Button } from "@/shared/ui/button";
import { ListHeader } from "@/shared/ui/list-layout";

import { useGuideDeletion } from "../_model/use-guide-deletion";
import { useGuideList } from "../_model/use-guide-list";

import { GuideDeleteDialog } from "./GuideDeleteDialog";
import { GuideFilters } from "./GuideFilters";
import { GuideTable } from "./GuideTable";
import { GuideViews, SaveViewButton, useGuideViews } from "./GuideViews";

export function AdminGuideList() {
  const ability = useConsoleAbility();
  return consolePolicy.canManage(ability) ? <GuideWorkspace /> : <GuideAccessNotice />;
}

function GuideAccessNotice() {
  const recovery = useAdminReauthentication();
  return recovery.requiresReauthentication ? (
    <AdminReauthenticationNotice recovery={recovery} />
  ) : (
    <p role="alert">응원법 목록을 조회할 권한이 없습니다.</p>
  );
}

function GuideWorkspace() {
  const {
    guides,
    filters,
    changeFilter,
    applyFilters,
    hasFilter,
    selection,
    setSelection,
    selected,
    sorting,
    pagination,
    onSortingChange,
    onPaginationChange,
    onPageOverflow,
    returnTo,
    error,
    refetch,
    isFetching,
  } = useGuideList();
  const deletion = useGuideDeletion(true, (ids) =>
    setSelection((previous) =>
      Object.fromEntries(Object.entries(previous).filter(([id]) => !ids.includes(id))),
    ),
  );
  const denied =
    (error instanceof ApiError || error instanceof ClientTransportError) &&
    (error.status === 401 || error.status === 403);
  if (deletion.recovery.requiresReauthentication)
    return <AdminReauthenticationNotice recovery={deletion.recovery} />;
  if (denied) return <p role="alert">로그인 상태와 응원법 조회 권한을 확인해 주세요.</p>;
  const protectedCount = selected.filter((guide) => !guide.deletable).length;
  return (
    <div className="space-y-3 md:space-y-4">
      <GuideListHeader
        returnTo={returnTo}
        filters={filters}
        guides={guides}
        changeFilter={changeFilter}
        applyFilters={applyFilters}
      />
      {error && (
        <p role="alert" className="text-sm">
          목록을 갱신하지 못해 이전 결과를 표시합니다. 다시 조회해 주세요.
        </p>
      )}
      {!deletion.targets.length && deletion.message && (
        <p role="status" className="text-sm">
          {deletion.message}
        </p>
      )}
      <GuideTable
        guides={guides}
        filters={filters}
        selectedCount={selected.length}
        sorting={sorting}
        pagination={pagination}
        onSortingChange={onSortingChange}
        onPaginationChange={onPaginationChange}
        onPageOverflow={onPageOverflow}
        returnTo={returnTo}
        canManage={!deletion.pending}
        hasFilter={hasFilter}
        selection={selection}
        onSelectionChange={setSelection}
        onRefresh={() => void refetch()}
        refreshing={isFetching}
        onDelete={deletion.requestSingleDelete}
        selectionActions={
          <div className="flex flex-wrap items-center gap-2">
            {protectedCount > 0 && (
              <p className="text-muted-foreground text-xs">
                내용 또는 공개 이력이 있는 {protectedCount}개를 제외해야 삭제할 수 있습니다.
              </p>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={deletion.pending}
              onClick={() => setSelection({})}
            >
              선택 해제
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={deletion.pending || protectedCount > 0}
              onClick={() => deletion.requestDelete(selected)}
            >
              선택 {selected.length}개 삭제
            </Button>
          </div>
        }
      />
      <GuideDeleteDialog deletion={deletion} canManage />
    </div>
  );
}

function GuideListHeader({
  returnTo,
  filters,
  guides,
  changeFilter,
  applyFilters,
}: Pick<
  ReturnType<typeof useGuideList>,
  "returnTo" | "filters" | "guides" | "changeFilter" | "applyFilters"
>) {
  const views = useGuideViews(filters);
  return (
    <>
      <ListHeader
        title="응원법 관리"
        compactOnMobile
        views={<GuideViews filters={filters} views={views} onApply={applyFilters} />}
        action={
          <Button className="h-11 px-2 md:h-9" asChild>
            <a href={adminLinks.guideCreateFromList(returnTo)}>
              <Plus aria-hidden className="hidden min-[360px]:block" />
              응원법 추가
            </a>
          </Button>
        }
      />
      <GuideFilters
        filters={filters}
        guides={guides}
        onChange={changeFilter}
        onApply={applyFilters}
        actions={<SaveViewButton views={views} />}
      />
    </>
  );
}
