"use client";

import { useCallback, useImperativeHandle, useRef, useState } from "react";
import { useForm, type UseFormReturn, useWatch } from "react-hook-form";
import type { LyricSegment } from "@oioi-bwg/contracts/song";
import {
  type AdminSongMutationResult,
  type SaveAdminSongLyrics,
  saveAdminSongLyricsSchema,
} from "@oioi-bwg/contracts/song";
import { toast } from "sonner";

import { useAdWatcher } from "@/shared/model/useAdWatcher";
import { YouTubePlayerInstance } from "@/shared/model/youtube";

import { parseLrc } from "../lib/lrc-parser";

import type { GuideDraftHandle, SongEditor } from "./types";
import { useLyricsEditor } from "./useLyricsEditor";

/** 드래그 선택 말풍선 툴바의 상태 */
export interface ToolbarState {
  show: boolean;
  x: number;
  y: number;
  lineIndex: number;
  segmentIndex: number;
  startOffset: number;
  endOffset: number;
}

export type SaveSongDataAction = (
  songId: string,
  data: SaveAdminSongLyrics,
) => Promise<AdminSongMutationResult>;

/**
 * AdminEditor의 모든 상태와 핸들러를 담는 단일 로직 게이트웨이.
 *
 * 이 파일 하나로 LyricsEditorClient의 전체 동작을 이해할 수 있습니다.
 * - 가사 편집 로직은 useLyricsEditor에 위임
 * - 어드민 전용 상태(YouTube ID, 저장, LRC Import, 툴바)를 추가로 관리
 */
export function useAdminEditor(song: SongEditor, saveSongData: SaveSongDataAction) {
  // ─── 가사 편집 (useLyricsEditor에 위임) ───────────────────────────────────
  const lyricsEditor = useLyricsEditor(song.lyrics);
  const {
    lyrics,
    currentIndex,
    setCurrentIndex,
    isRecording,
    setIsRecording,
    currentTimeRef,
    onTimeUpdate,
    subscribeToTime,
    updateLine,
    captureTime,
    addExtraLine,
    addSegmentToExtra,
    removeSegmentFromExtra,
    deleteLine,
    importLyrics,
    applyGlobalOffset,
    undo,
    redo,
    canUndo,
    canRedo,
  } = lyricsEditor;

  // ─── 어드민 전용 상태 ───────────────────────────────────────────────────────
  const [playerState, setPlayerState] = useState(-1);
  const [player, setPlayer] = useState<YouTubePlayerInstance | null>(null);
  const videoForm = useForm({ defaultValues: { youtubeId: song.youtubeId } });
  const youtubeId = useWatch({ control: videoForm.control, name: "youtubeId" });
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [lrcInput, setLrcInput] = useState("");
  const [toolbar, setToolbar] = useState<ToolbarState | null>(null);
  const { isSaving, hasSaved, saveBlocked, handleSave } = useEditorSave({
    song,
    saveSongData,
    lyricsEditor,
    videoForm,
    youtubeId,
    setToolbar,
  });

  /** 마지막으로 추가된 추임새 행의 시간. 포커스 이동에 사용. */
  const lastAddedTimeRef = useRef<number | null>(null);

  const handleAddExtraLine = useCallback(
    (index?: number) => {
      const time = addExtraLine(index);
      lastAddedTimeRef.current = time;
      return time;
    },
    [addExtraLine],
  );

  /** 광고 감시 훅 (광고 재생 중에는 시간 업데이트 차단) */
  const isAdPlaying = useAdWatcher(player, youtubeId);

  const handleCaptureTime = useCallback(
    (index: number) => {
      if (player && !isAdPlaying) captureTime(index);
    },
    [player, isAdPlaying, captureTime],
  );

  // ─── 어드민 전용 핸들러 ───────────────────────────────────────────────────

  /**
   * 광고 재생 중에는 시간 업데이트를 차단하여 싱크 오차를 방지합니다.
   */
  const handleTimeUpdate = useCallback(
    (time: number) => {
      if (!isAdPlaying) onTimeUpdate(time);
    },
    [isAdPlaying, onTimeUpdate],
  );

  /**
   * YouTube URL 또는 ID 입력값에서 11자리 영상 ID를 추출하여 저장합니다.
   */
  const handleYoutubeIdChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const val = e.target.value;
      const match = val.match(
        /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/,
      );
      const next = match?.[1] ?? val;
      if (next !== videoForm.getValues("youtubeId")) {
        setPlayer(null);
        setPlayerState(-1);
        onTimeUpdate(0);
      }
      videoForm.setValue("youtubeId", next, { shouldDirty: true });
    },
    [videoForm, onTimeUpdate],
  );

  /**
   * LRC 형식 텍스트를 파싱하여 가사를 교체합니다.
   */
  const handleImportLrc = useCallback(() => {
    try {
      const parsed = parseLrc(lrcInput);
      if (parsed.length > 0) {
        importLyrics(parsed);
        setIsImportOpen(false);
        setLrcInput("");
      } else {
        toast.error("파싱된 가사가 없습니다. 형식을 확인해 주세요.");
      }
    } catch (_e) {
      toast.error("LRC 파싱 중 오류가 발생했습니다.");
    }
  }, [lrcInput, importLyrics]);

  /**
   * 일반 가사 텍스트 드래그 선택 시 말풍선 툴바를 표시합니다.
   * data-line / data-seg 속성을 통해 선택된 세그먼트 위치를 파악합니다.
   */
  const handleMouseUpText = useCallback((e: React.MouseEvent, lineIndex: number) => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) {
      setToolbar(null);
      return;
    }

    let node = selection.anchorNode;
    if (!node) return;
    if (node.nodeType === Node.TEXT_NODE) node = node.parentElement;

    const element = node as HTMLElement;
    const lineIdxStr = element.getAttribute("data-line");
    const segIdxStr = element.getAttribute("data-seg");

    const focusNode = selection.focusNode;
    const focusElement =
      focusNode?.nodeType === Node.TEXT_NODE
        ? focusNode.parentElement
        : (focusNode as Element | null);
    if (
      focusElement?.getAttribute("data-line") !== lineIdxStr ||
      focusElement?.getAttribute("data-seg") !== segIdxStr
    ) {
      setToolbar(null);
      return;
    }

    if (lineIdxStr && segIdxStr && parseInt(lineIdxStr) === lineIndex) {
      const rect = selection.getRangeAt(0).getBoundingClientRect();
      const start = Math.min(selection.anchorOffset, selection.focusOffset);
      const end = Math.max(selection.anchorOffset, selection.focusOffset);

      if (start !== end) {
        setToolbar({
          show: true,
          x: rect.left + rect.width / 2,
          y: rect.top - 40,
          lineIndex,
          segmentIndex: parseInt(segIdxStr),
          startOffset: start,
          endOffset: end,
        });
      }
    }
  }, []);

  /**
   * 말풍선 툴바에서 텍스트 선택 범위를 Echo 또는 일반 세그먼트로 분리합니다.
   * 선택 전/중/후 텍스트를 각각 별도 세그먼트로 쪼갭니다.
   */
  const handleSplitSegment = useCallback(
    (type: "echo" | "reset") => {
      if (!toolbar) return;
      const { lineIndex, segmentIndex, startOffset, endOffset } = toolbar;

      const line = lyrics[lineIndex];
      if (!line) return;
      const seg = line.segments[segmentIndex];
      if (!seg) return;

      const beforeText = seg.text.slice(0, startOffset);
      const selectedText = seg.text.slice(startOffset, endOffset);
      const afterText = seg.text.slice(endOffset);

      const newSegments = [...line.segments];
      const replacements: LyricSegment[] = [];

      if (beforeText) replacements.push({ ...seg, text: beforeText });
      if (selectedText) {
        replacements.push({
          ...seg,
          text: selectedText,
          isCheer: type === "echo",
          isEcho: type === "echo",
        });
      }
      if (afterText) replacements.push({ ...seg, text: afterText });

      newSegments.splice(segmentIndex, 1, ...replacements);
      updateLine(lineIndex, { segments: newSegments });
      setToolbar(null);
      window.getSelection()?.removeAllRanges();
    },
    [toolbar, lyrics, updateLine],
  );

  /**
   * 현재 재생 시간을 기준으로 특정 세그먼트의 startTimeOffset을 캡처합니다.
   * offset = 현재 재생 시간 - 라인의 startTime (최소 0)
   */
  const captureSegmentOffset = useCallback(
    (lineIndex: number, segmentIndex: number) => {
      if (!player || isAdPlaying) return;
      const line = lyrics[lineIndex];
      if (!line) return;
      const offset = parseFloat((currentTimeRef.current - line.startTime).toFixed(2));
      const newSegments = [...line.segments];
      newSegments[segmentIndex] = {
        ...newSegments[segmentIndex],
        startTimeOffset: Math.max(0, offset),
      };
      updateLine(lineIndex, { segments: newSegments });
    },
    [lyrics, currentTimeRef, updateLine, player, isAdPlaying],
  );

  /**
   * 특정 세그먼트의 속성을 부분 업데이트하는 헬퍼.
   */
  const updateSegment = useCallback(
    (lineIndex: number, segmentIndex: number, partial: Partial<LyricSegment>) => {
      const line = lyrics[lineIndex];
      if (!line) return;
      const newSegments = [...line.segments];
      newSegments[segmentIndex] = { ...newSegments[segmentIndex], ...partial };
      updateLine(lineIndex, { segments: newSegments });
    },
    [lyrics, updateLine],
  );

  /**
   * 현재 선택된 행(currentIndex)의 startTime만 ±offset합니다.
   * currentIndex가 -1이면 아무 동작도 하지 않습니다.
   */
  const applyRowOffset = useCallback(
    (offsetSeconds: number) => {
      if (currentIndex < 0) return;
      const line = lyrics[currentIndex];
      if (!line) return;
      const newTime = Math.max(0, parseFloat((line.startTime + offsetSeconds).toFixed(2)));
      updateLine(currentIndex, { startTime: newTime });
    },
    [currentIndex, lyrics, updateLine],
  );
  return {
    songId: song.id,
    title: song.title,
    albumName: song.albumName,
    isDirty: lyricsEditor.isDirty || videoForm.formState.isDirty,
    isVideoDirty: videoForm.formState.isDirty,
    currentTimeRef,
    // 가사 편집 (useLyricsEditor 위임)
    lyrics,
    currentIndex,
    setCurrentIndex,
    isRecording,
    setIsRecording,
    subscribeToTime,
    updateLine,
    editNote: lyricsEditor.editNote,
    editSelection: lyricsEditor.editSelection,
    captureTime: handleCaptureTime,
    addExtraLine: handleAddExtraLine,
    addSegmentToExtra,
    removeSegmentFromExtra,
    deleteLine,
    applyGlobalOffset,
    undo,
    redo,
    canUndo,
    canRedo,

    // 어드민 전용 상태
    youtubeId,
    player,
    playerState,
    setPlayerState,
    isSaving,
    saveBlocked,
    hasSaved,
    isImportOpen,
    lrcInput,
    isAdPlaying,
    toolbar,
    lastAddedTimeRef,

    // 어드민 전용 핸들러
    setPlayer,
    setIsImportOpen,
    setLrcInput,
    setToolbar,
    handleTimeUpdate,
    handleYoutubeIdChange,
    handleSave,
    handleImportLrc,
    handleMouseUpText,
    handleSplitSegment,
    captureSegmentOffset,
    updateSegment,
    applyRowOffset,
  };
}

/** useAdminEditor의 반환 타입 (Context 타입으로 사용) */
export type AdminEditorStore = ReturnType<typeof useAdminEditor>;

/** 제출한 입력만 저장 기준으로 삼고 명시적인 작업본 확인 후에만 충돌 버전을 바꾼다. */
function useEditorSave({
  song,
  saveSongData,
  lyricsEditor,
  videoForm,
  youtubeId,
  setToolbar,
}: {
  song: SongEditor;
  saveSongData: SaveSongDataAction;
  lyricsEditor: ReturnType<typeof useLyricsEditor>;
  videoForm: UseFormReturn<{ youtubeId: string }>;
  youtubeId: string;
  setToolbar: (toolbar: ToolbarState | null) => void;
}) {
  const { lyrics, importLyrics, markSaved } = lyricsEditor;
  const [isSaving, setIsSaving] = useState(false);
  const [hasSaved, setHasSaved] = useState(false);
  const savingRef = useRef(false);
  const guideWriteRef = useRef(song.guideWrite);

  const saveBlocked = song.draft?.saveBlocked ?? false;
  useImperativeHandle(song.draft?.handle, (): GuideDraftHandle => ({
    readLyrics: () => lyrics,
    acceptSnapshot: (snapshot, version, replace) => {
      if (replace) {
        importLyrics(snapshot);
        setToolbar(null);
      }
      markSaved(snapshot);
      guideWriteRef.current = version;
      setHasSaved(false);
    },
  }));

  /**
   * 현재 가사와 YouTube ID를 DB에 저장합니다.
   */
  const handleSave = useCallback(async () => {
    if (savingRef.current || saveBlocked) return;
    const input = saveAdminSongLyricsSchema.safeParse({
      lyrics,
      youtubeId,
      ...(guideWriteRef.current ? { guideWrite: guideWriteRef.current } : {}),
    });
    if (!input.success) {
      toast.error("가사와 노트의 내용·시각을 확인해 주세요.");
      return;
    }
    savingRef.current = true;
    setIsSaving(true);
    setHasSaved(false);
    try {
      const saved = await saveSongData(song.id, input.data);
      guideWriteRef.current = saved.guideWrite;
      markSaved(lyrics);
      const currentVideo = videoForm.getValues("youtubeId");
      videoForm.reset({ youtubeId });
      if (currentVideo !== youtubeId)
        videoForm.setValue("youtubeId", currentVideo, { shouldDirty: true });
      setHasSaved(true);
      toast.success(
        song.draft
          ? "제출한 작업본을 저장했습니다. 공개 상태는 바뀌지 않습니다."
          : "저장되었습니다.",
      );
    } catch {
      // 작업본은 해당 편집 화면에서, 기존 곡 저장은 MutationCache에서 안내한다.
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  }, [song.id, song.draft, saveBlocked, lyrics, youtubeId, saveSongData, markSaved, videoForm]);

  return { isSaving, hasSaved, saveBlocked, handleSave };
}
