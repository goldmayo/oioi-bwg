import { entityIdSchema } from "@oioi-bwg/contracts/entity-id";
import { AppError } from "@oioi-bwg/server/errors/app-error";
import { listAdminAlbums } from "@oioi-bwg/server/services/album-service";
import { getAdminSongInformation } from "@oioi-bwg/server/services/song-service";
import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { notFound } from "next/navigation";

import { albumQueryKeys } from "@/entities/album";
import { songQueryKeys } from "@/entities/song";

import { getAdminPageContext, rethrowAdminPageError } from "@/server/auth/admin-page-context";
import { getRequestAuthorization } from "@/server/auth/request-context";

import { getQueryClient } from "@/shared/api/query/get-query-client";
import { adminPaths } from "@/shared/config/admin-routes";
import { safeReturnPath } from "@/shared/lib/safe-return-path";

import { AdminPageLocation } from "../../../_model/admin-location";

import { AdminSongScreen } from "./AdminSongScreen";

export async function SongScreenServer({
  id,
  mode,
  returnTo,
}: {
  returnTo?: string | string[];
  id?: string;
  mode: "view" | "edit" | "create";
}) {
  const context = await getAdminPageContext();
  if (id && !entityIdSchema.safeParse(id).success) notFound();
  const [albums, song] = await Promise.all([
    listAdminAlbums(context),
    id ? getAdminSongInformation(context, id) : Promise.resolve(null),
  ]).catch(async (error: unknown) => {
    if (error instanceof AppError && error.code === "SONG_NOT_FOUND") notFound();
    return rethrowAdminPageError(error, await getRequestAuthorization());
  });
  const list = safeReturnPath(returnTo, adminPaths.songList, [adminPaths.songList]).split("#")[0];
  const client = getQueryClient();
  client.setQueryData(albumQueryKeys.adminList(), albums);
  if (song) client.setQueryData(songQueryKeys.adminInformation(song.id), song);
  return (
    <div className={mode === "view" ? "flex min-h-full min-w-0" : "min-w-0 p-4 sm:p-6 lg:p-8"}>
      <div
        className={
          mode === "view"
            ? "flex w-full min-w-0 flex-col"
            : mode === "edit"
              ? "mx-auto w-full max-w-7xl"
              : "mx-auto w-full max-w-3xl"
        }
      >
        <AdminPageLocation
          parentHref={id ? `${list}#song-${id}` : list}
          title={
            song ? `${song.title} · ${mode === "edit" ? "곡 정보 수정" : "곡 정보"}` : "곡 추가"
          }
        />
        <HydrationBoundary state={dehydrate(client)}>
          <AdminSongScreen id={id} mode={mode} returnTo={list} />
        </HydrationBoundary>
      </div>
    </div>
  );
}
