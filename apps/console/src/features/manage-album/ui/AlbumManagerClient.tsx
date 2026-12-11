"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import type {
  OnChangeFn,
  PaginationState,
  RowSelectionState,
  SortingState,
} from "@tanstack/react-table";
import { useQueryStates } from "nuqs";

import type { AdminAlbumSummary } from "@/entities/album";
import { albumQueryKeys } from "@/entities/album";
import { albumMutations, albumQueries } from "@/entities/album/api";

import { adminLinks, adminPaths } from "@/shared/config/admin-routes";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { ListHeader, ListSelection, ListToolbar } from "@/shared/ui/list-layout";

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
  } = useSuspenseQuery(albumQueries.adminList());
  const [selection, setSelection] = useState<RowSelectionState>({});
  const selectedCount = albums.filter((album) => selection[album.id]).length;
  const [query, setQuery] = useQueryStates(albumListSearchParams, { scroll: false });
  const { search, sort, page, size } = query;
  const pagination = useMemo<PaginationState>(
    () => ({ pageIndex: page, pageSize: size }),
    [page, size],
  );
  const onSortingChange = useCallback<OnChangeFn<SortingState>>(
    (updater) => {
      void setQuery(
        (previous) => ({
          sort: typeof updater === "function" ? updater(previous.sort) : updater,
          page: 0,
        }),
        { history: "push" },
      );
    },
    [setQuery],
  );
  const onPaginationChange = useCallback<OnChangeFn<PaginationState>>(
    (updater) => {
      void setQuery(
        (previous) => {
          const current = { pageIndex: previous.page, pageSize: previous.size };
          const next = typeof updater === "function" ? updater(current) : updater;
          return {
            page: next.pageSize === previous.size ? Math.max(0, next.pageIndex) : 0,
            size: albumListSearchParams.size.parse(String(next.pageSize)) ?? 10,
          };
        },
        { history: "push" },
      );
    },
    [setQuery],
  );
  const onPageOverflow = useCallback(
    (pageIndex: number) => {
      void setQuery({ page: pageIndex }, { history: "replace" });
    },
    [setQuery],
  );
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

  const handleEdit = useCallback(
    (album: AdminAlbumSummary) => {
      window.location.assign(
        `${adminLinks.albumEdit(album.id)}?${new URLSearchParams({ returnTo })}`,
      );
    },
    [returnTo],
  );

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
        description="앨범을 추가, 수정, 삭제할 수 있습니다."
        action={
          canManage && (
            <Button variant="q" className="h-11 md:h-9" asChild>
              <a href={`${adminPaths.albumCreate}?${new URLSearchParams({ returnTo })}`}>
                앨범 추가
              </a>
            </Button>
          )
        }
      />
      <ListToolbar
        selection={<ListSelection count={selectedCount} onClear={() => setSelection({})} />}
      >
        <Input
          aria-label="앨범 검색"
          placeholder="앨범 이름 또는 slug로 검색..."
          value={search}
          onChange={(event) =>
            void setQuery({ search: event.target.value, page: 0 }, { history: "replace" })
          }
          className="h-11 md:h-9 md:max-w-xs"
        />
      </ListToolbar>

      <AlbumManagerTable
        albums={albums}
        search={search}
        sorting={sort}
        pagination={pagination}
        onSortingChange={onSortingChange}
        onPaginationChange={onPaginationChange}
        onPageOverflow={onPageOverflow}
        selection={selection}
        onSelectionChange={setSelection}
        canManage={canManage}
        hasFilter={!!search}
        onEdit={handleEdit}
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
