"use client";

import { type ReactNode, useCallback, useRef, useState } from "react";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import type { OnChangeFn, RowSelectionState } from "@tanstack/react-table";
import { Download, Plus } from "lucide-react";
import { useQueryStates } from "nuqs";

import { albumQueries } from "@/entities/album/api";
import type { AdminSongSummary } from "@/entities/song";
import { songQueryKeys } from "@/entities/song";
import { songMutations, songQueries } from "@/entities/song/api";

import { adminLinks, adminPaths } from "@/shared/config/admin-routes";
import { useListPagination } from "@/shared/model/use-list-pagination";
import { Button } from "@/shared/ui/button";
import { ListHeader } from "@/shared/ui/list-layout";

import {
  serializeSongList,
  songListSearchParams,
  withSongList,
} from "../model/song-list-search-params";
import { createWaveformDownload } from "../model/waveform-manifest";

import { SongDeleteDialog } from "./SongDeleteDialog";
import { SongManagerTable } from "./SongManagerTable";
import { SongManagerToolbar } from "./SongManagerToolbar";

interface SongManagerClientProps {
  canManage: boolean;
  submissionNotice?: ReactNode;
  onMutationError?: (error: unknown) => void;
}

export function SongManagerClient({
  canManage,
  submissionNotice,
  onMutationError,
}: SongManagerClientProps) {
  const queryClient = useQueryClient();
  const songList = useSuspenseQuery(songQueries.adminList());
  const albumList = useSuspenseQuery(albumQueries.adminList());
  const songs = songList.data.items;
  const [query, setQuery] = useQueryStates(songListSearchParams, { scroll: false });
  const { search, album: albumFilter } = query;
  const pagination = useListPagination(query, setQuery);
  const returnTo = serializeSongList(adminPaths.songList, query);
  const [selection, setSelection] = useState<RowSelectionState>({});
  const [downloadError, setDownloadError] = useState("");
  const selectedSongs = songs.filter((song) => selection[song.id]);
  const onSelectionChange = useCallback<OnChangeFn<RowSelectionState>>((updater) => {
    setSelection(updater);
    setDownloadError("");
  }, []);
  function downloadManifest() {
    if (!canManage) return;
    try {
      const file = createWaveformDownload(selectedSongs);
      const url = URL.createObjectURL(new Blob([file.content], { type: "application/json" }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = file.filename;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setDownloadError("");
    } catch (error) {
      setDownloadError(error instanceof Error ? error.message : "작업 파일을 만들지 못했습니다.");
    }
  }
  const [deleteTarget, setDeleteTarget] = useState<AdminSongSummary | null>(null);
  const deletingId = useRef<string | null>(null);
  const changeDeleteTarget = useCallback((target: AdminSongSummary | null) => {
    if (deletingId.current === null) setDeleteTarget(target);
  }, []);
  const deleteMutation = useMutation({ ...songMutations.delete(), onError: onMutationError });
  const invalidateSongs = useCallback(
    () => queryClient.invalidateQueries({ queryKey: songQueryKeys.adminList() }),
    [queryClient],
  );
  const handleEdit = useCallback(
    (song: AdminSongSummary) => {
      window.location.assign(withSongList(adminLinks.songEdit(song.id), returnTo));
    },
    [returnTo],
  );
  const handleDelete = useCallback(() => {
    if (!canManage || !deleteTarget || deletingId.current !== null) return;
    deletingId.current = deleteTarget.id;
    deleteMutation.mutate(deleteTarget.id, {
      onSuccess: (_data, id) => {
        setDeleteTarget((current) => (current?.id === id ? null : current));
        void invalidateSongs();
      },
      onSettled: () => {
        deletingId.current = null;
      },
    });
  }, [canManage, deleteMutation, deleteTarget, invalidateSongs]);
  return (
    <div className="space-y-3 md:space-y-4">
      <ListHeader
        title="곡 관리"
        compactOnMobile
        description={canManage ? "곡 추가 시 LRC 파일이 필요합니다." : undefined}
        action={
          canManage && (
            <Button className="h-11 md:h-9" asChild>
              <a href={withSongList(adminPaths.songCreate, returnTo)}>
                <Plus aria-hidden />곡 추가
              </a>
            </Button>
          )
        }
      />
      <SongManagerToolbar
        search={search}
        albumFilter={albumFilter}
        albums={albumList.data.items}
        onSearchChange={(value) =>
          void setQuery({ search: value, page: 0 }, { history: "replace" })
        }
        onAlbumChange={(value) => setQuery({ album: value, page: 0 }, { history: "push" })}
        onClear={() => void setQuery({ search: "", album: "all", page: 0 }, { history: "push" })}
      />
      {(songList.isRefetchError || albumList.isRefetchError) && (
        <p role="alert" className="text-destructive text-sm">
          곡 또는 앨범 목록을 갱신하지 못했습니다. 다시 조회해 주세요.
        </p>
      )}
      {downloadError && (
        <p role="alert" className="text-destructive text-sm">
          {downloadError}
        </p>
      )}
      <SongManagerTable
        songs={songs}
        {...pagination}
        returnTo={returnTo}
        refreshing={songList.isFetching || albumList.isFetching}
        onRefresh={() => {
          void songList.refetch();
          void albumList.refetch();
        }}
        selectionActions={
          <>
            <Button variant="ghost" size="sm" onClick={() => onSelectionChange({})}>
              선택 해제
            </Button>
            <Button variant="outline" size="sm" disabled={!canManage} onClick={downloadManifest}>
              <Download aria-hidden />
              파형 작업 파일 다운로드 ({selectedSongs.length}곡)
            </Button>
          </>
        }
        search={search}
        albumFilter={albumFilter}
        selection={selection}
        onSelectionChange={onSelectionChange}
        canManage={canManage}
        hasFilter={!!search || albumFilter !== "all"}
        onEdit={handleEdit}
        onDelete={changeDeleteTarget}
      />
      {submissionNotice}
      {canManage && (
        <SongDeleteDialog
          song={deleteTarget}
          pending={deleteMutation.isPending}
          onClose={() => changeDeleteTarget(null)}
          onConfirm={handleDelete}
        />
      )}
    </div>
  );
}
