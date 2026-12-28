"use client";

import { useCallback, useRef, useState } from "react";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useQueryStates } from "nuqs";

import type { AdminAlbumSummary } from "@/entities/album";
import { albumQueryKeys } from "@/entities/album";
import { albumMutations, albumQueries } from "@/entities/album/api";

import { adminPaths } from "@/shared/config/admin-routes";
import { useListPagination } from "@/shared/model/use-list-pagination";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { ListFilters } from "@/shared/ui/list-filters";
import { FilterChips, ListHeader } from "@/shared/ui/list-layout";

import { albumListSearchParams, serializeAlbumList } from "../model/album-list-search-params";

import { AlbumManagerTable } from "./AlbumManagerTable";

interface AlbumManagerClientProps {
  canManage: boolean;
  onMutationError?: (error: unknown) => void;
  onNameChangeOrDelete?: () => void;
}

export function AlbumManagerClient({
  canManage,
  onMutationError,
  onNameChangeOrDelete,
}: AlbumManagerClientProps) {
  const queryClient = useQueryClient();
  const {
    data: { items: albums },
    refetch,
    isFetching,
    isRefetchError,
  } = useSuspenseQuery(albumQueries.adminList());
  const [query, setQuery] = useQueryStates(albumListSearchParams, { scroll: false });
  const { search } = query;
  const pagination = useListPagination(query, setQuery);
  const changeSearch = (value: string) =>
    void setQuery({ search: value, page: 0 }, { history: "replace" });
  const returnTo = serializeAlbumList(adminPaths.albumList, query);

  // 삭제 확인 다이얼로그
  const [deleteTarget, setDeleteTarget] = useState<AdminAlbumSummary | null>(null);
  const deletingId = useRef<string | null>(null);
  const changeDeleteTarget = useCallback((target: AdminAlbumSummary | null) => {
    if (deletingId.current === null) setDeleteTarget(target);
  }, []);

  const deleteMutation = useMutation({
    ...albumMutations.delete(),
    onError: onMutationError,
  });

  const invalidateAlbums = useCallback(
    () => queryClient.invalidateQueries({ queryKey: albumQueryKeys.adminList() }),
    [queryClient],
  );

  const handleDelete = useCallback(() => {
    if (!canManage || !deleteTarget || deletingId.current !== null) return;
    deletingId.current = deleteTarget.id;
    deleteMutation.mutate(deleteTarget.id, {
      onSuccess: (_data, id) => {
        setDeleteTarget((current) => (current?.id === id ? null : current));
        onNameChangeOrDelete?.();
        void invalidateAlbums();
      },
      onSettled: () => {
        deletingId.current = null;
      },
    });
  }, [canManage, deleteMutation, deleteTarget, invalidateAlbums, onNameChangeOrDelete]);

  return (
    <div className="space-y-3 md:space-y-4">
      <ListHeader
        title="앨범 관리"
        compactOnMobile
        action={
          canManage && (
            <Button className="h-11 md:h-9" asChild>
              <a href={`${adminPaths.albumCreate}?${new URLSearchParams({ returnTo })}`}>
                <Plus aria-hidden />
                앨범 추가
              </a>
            </Button>
          )
        }
      />
      <ListFilters
        label="앨범 검색"
        placeholder="앨범 이름 또는 slug 검색"
        search={search}
        onSearch={changeSearch}
      />
      {search && (
        <FilterChips items={[{ label: `검색 · ${search}`, onRemove: () => changeSearch("") }]} />
      )}
      {isRefetchError && (
        <p role="alert" className="text-destructive text-sm">
          앨범 목록을 갱신하지 못했습니다. 이전 결과를 표시합니다. 다시 조회해 주세요.
        </p>
      )}

      <AlbumManagerTable
        albums={albums}
        search={search}
        {...pagination}
        onRefresh={() => void refetch()}
        refreshing={isFetching}
        canManage={canManage}
        hasFilter={!!search}
        returnTo={returnTo}
        onDelete={changeDeleteTarget}
      />

      {/* 삭제 확인 다이얼로그 */}
      {canManage && (
        <Dialog
          open={!!deleteTarget}
          onOpenChange={(open) => {
            if (!open) changeDeleteTarget(null);
          }}
        >
          <DialogContent showCloseButton={!deleteMutation.isPending}>
            <DialogHeader>
              <DialogTitle>앨범 삭제</DialogTitle>
              <DialogDescription>
                <strong>&ldquo;{deleteTarget?.name}&rdquo;</strong> 앨범을 삭제하시겠습니까?
                <br />
                <span className="text-destructive font-semibold">
                  소속된 모든 곡이 함께 삭제됩니다.
                </span>
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                variant="outline"
                disabled={deleteMutation.isPending}
                onClick={() => changeDeleteTarget(null)}
              >
                취소
              </Button>
              <Button
                variant="destructive"
                disabled={deleteMutation.isPending}
                onClick={handleDelete}
              >
                삭제
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
