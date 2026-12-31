"use client";

import type { ReactNode } from "react";

import { adminLinks, adminPaths } from "@/shared/config/admin-routes";
import { Button } from "@/shared/ui/button";

import { withSongList } from "../model/song-list-search-params";
import { useSongScreen } from "../model/use-song-screen";

import { SongForm } from "./SongForm";
import { SongGuideSummary, SongInformation } from "./SongInformation";

export function SongScreen({
  id,
  mode,
  returnTo = adminPaths.songList,
  canManage,
  submissionNotice,
  onMutationError,
}: {
  id?: string;
  returnTo?: string;
  mode: "view" | "edit" | "create";
  canManage: boolean;
  submissionNotice?: ReactNode;
  onMutationError?: (error: unknown) => void;
}) {
  const { information, albums, submit, saved, confirmation } = useSongScreen({
    id,
    canManage,
    onMutationError,
    returnTo,
  });
  const song = information.data;
  if (id && confirmation) {
    return (
      <section className="space-y-4 py-6">
        {submissionNotice}
        <h1 className="text-xl font-semibold">저장 완료</h1>
        <p role="status">{confirmation}</p>
        {canManage && (
          <>
            {information.isFetching ? (
              <p role="status">최신 곡 정보를 확인하고 있습니다.</p>
            ) : information.isError ? (
              <div className="space-y-3">
                <p role="alert">최신 곡 정보를 불러오지 못했습니다. 다시 저장할 필요는 없습니다.</p>
                <Button variant="outline" onClick={() => void information.refetch()}>
                  곡 정보 다시 불러오기
                </Button>
              </div>
            ) : (
              <Button asChild>
                <a href={withSongList(adminLinks.song(id), returnTo)}>곡 정보 보기</a>
              </Button>
            )}
            <Button variant="ghost" asChild>
              <a href={returnTo}>곡 목록으로</a>
            </Button>
          </>
        )}
      </section>
    );
  }
  if (id && !song)
    return (
      <div role="status" className="space-y-4 py-8">
        <p>
          {information.isError ? "곡 정보를 불러오지 못했습니다." : "곡 정보를 불러오는 중입니다."}
        </p>
        {information.isError && (
          <Button variant="outline" onClick={() => void information.refetch()}>
            다시 시도
          </Button>
        )}
      </div>
    );
  return (
    <>
      {mode === "view" && song ? (
        <>
          {submissionNotice}
          <SongInformation song={song} canManage={canManage} returnTo={returnTo} />
        </>
      ) : (
        <SongForm
          key={id ?? "new"}
          albums={albums}
          song={song}
          canSubmit={canManage}
          guideSummary={
            song ? (
              <SongGuideSummary
                song={song}
                canManage={canManage}
                returnHref={withSongList(adminLinks.songEdit(song.id), returnTo)}
              />
            ) : undefined
          }
          submissionNotice={submissionNotice}
          onSubmit={submit}
          onSaved={saved}
          onCancel={() =>
            window.location.replace(id ? withSongList(adminLinks.song(id), returnTo) : returnTo)
          }
        />
      )}
    </>
  );
}
