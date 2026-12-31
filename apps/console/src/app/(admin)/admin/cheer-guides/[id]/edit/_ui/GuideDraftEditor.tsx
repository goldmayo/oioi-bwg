"use client";
import { AdminReauthenticationNotice } from "@/features/auth";
import { LazyLyricsEditor } from "@/features/manage-lyrics";

import { useGuideDraftEditor } from "../_model/use-guide-draft-editor";

import { DraftRecovery } from "./DraftRecovery";
export function GuideDraftEditor({ id, accountId }: { id: string; accountId: string }) {
  const editor = useGuideDraftEditor(id);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <AdminReauthenticationNotice recovery={editor.recovery} />
      {!editor.canManage && !editor.recovery.requiresReauthentication && (
        <p role="alert">관리 권한이 없습니다. 작성 중인 내용은 이 화면에 유지됩니다.</p>
      )}
      {editor.canManage && editor.problem && (
        <DraftRecovery editor={editor} problem={editor.problem} />
      )}
      {editor.canManage && editor.rejection && (
        <p role="alert" className="text-destructive px-4 py-2 text-sm">
          {editor.rejection}
        </p>
      )}
      <fieldset disabled={!editor.canManage} className="min-h-0 min-w-0 flex-1 border-0 p-0">
        <LazyLyricsEditor
          key={id}
          song={editor.song}
          accountId={accountId}
          saveSongData={editor.saveSongData}
          disabled={!editor.canManage}
          saveLabel="작업본 저장"
          referenceVideoReadOnly
          waveformImport={
            editor.guide.referenceYoutubeId === editor.guide.song.currentYoutubeId
              ? {
                  videoId: editor.guide.referenceYoutubeId,
                  onError: editor.recovery.handleMutationError,
                }
              : undefined
          }
        />
      </fieldset>
    </div>
  );
}
