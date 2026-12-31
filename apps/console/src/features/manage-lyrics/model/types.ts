import type { Ref } from "react";
import type { GuideWriteVersion, LyricsData } from "@oioi-bwg/contracts/song";

/** 명시적으로 확인한 작업본만 반영한다. 파형·재생·실행 취소 상태는 편집기가 계속 소유한다. */
export interface GuideDraftHandle {
  readLyrics: () => LyricsData;
  acceptSnapshot: (lyrics: LyricsData, version: GuideWriteVersion, replace: boolean) => void;
}

/** 가사 편집기를 초기화하는 feature 전용 Song projection이다. */
export interface SongEditor {
  id: string;
  title: string;
  albumName?: string;
  youtubeId: string;
  lyrics: LyricsData;
  guideWrite?: GuideWriteVersion;
  draft?: { saveBlocked: boolean; handle: Ref<GuideDraftHandle> };
}

export interface WaveformImportControls {
  videoId: string;
  onError: (error: unknown) => void;
}

/** 메뉴 계층은 Console 루트가, 실제 진입 화면 복귀는 편집 화면이 소유한다. */
export interface EditorReturnTarget {
  href: string;
  label: string;
  description?: string;
}
