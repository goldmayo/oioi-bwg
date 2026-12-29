import { createRef } from "react";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { GuideDraftHandle } from "./types";
import { useAdminEditor } from "./useAdminEditor";

const saveSongData = vi.fn();
const { mockToastError, mockToastSuccess } = vi.hoisted(() => ({
  mockToastError: vi.fn(),
  mockToastSuccess: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { error: mockToastError, success: mockToastSuccess },
}));

describe("useAdminEditor 훅 테스트", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockSong = {
    id: "019a0170-0000-7000-8000-000000000001",
    title: "Test Song",
    youtubeId: "test_initial_id",
    lyrics: [
      {
        startTime: 10,
        isExtra: false,
        segments: [
          { text: "첫 번째 가사 라인입니다", isCheer: false, isEcho: false, startTimeOffset: 0 },
        ],
      },
      {
        startTime: 20,
        isExtra: false,
        segments: [{ text: "두 번째 가사", isCheer: false, isEcho: false, startTimeOffset: 0 }],
      },
    ],
  };

  describe("handleYoutubeIdChange (Right-BICEP - Boundary)", () => {
    it("일반적인 유튜브 URL부터 아주 복잡한 쿼리 파라미터가 섞인 URL까지 11자리 ID를 정확히 파싱해야 한다", () => {
      const { result } = renderHook(() => useAdminEditor(mockSong, saveSongData));

      // 1. 일반 웹 유튜브 URL
      act(() => {
        result.current.handleYoutubeIdChange({
          target: { value: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" },
        } as never);
      });
      expect(result.current.youtubeId).toBe("dQw4w9WgXcQ");

      // 2. youtu.be 축약된 URL + 기타 파라미터
      act(() => {
        result.current.handleYoutubeIdChange({
          target: { value: "https://youtu.be/kffacxfA7G4?si=123" },
        } as never);
      });
      expect(result.current.youtubeId).toBe("kffacxfA7G4");

      // 3. ID 단독문자열 일 때 그대로 반환 (Fallback)
      act(() => {
        result.current.handleYoutubeIdChange({ target: { value: "just_id_123" } } as never);
      });
      expect(result.current.youtubeId).toBe("just_id_123");
    });
  });

  describe("handleSplitSegment (Cross-check - 교차 검증)", () => {
    it("말풍선 툴바에서 텍스트를 드래그하고 분리 버튼을 누르면, 세그먼트가 3분할되며 합쳤을 때 원본 텍스트 길이를 일치해야 한다", () => {
      const { result } = renderHook(() => useAdminEditor(mockSong, saveSongData));

      // Given: 0번째의 가사를 분할할 수동 툴바 State 셋팅 ("첫 번째"를 드래그했다고 시뮬레이션)
      // "첫 번째 가사 라인입니다" => 앞: "첫 ", 중간(선택): "번째", 뒤: " 가사 라인입니다"
      act(() => {
        result.current.setToolbar({
          show: true,
          x: 0,
          y: 0,
          lineIndex: 0,
          segmentIndex: 0, // 원래는 1개짜리 통 세그먼트
          startOffset: 2, // "첫 "의 끝 위치
          endOffset: 4, // "번째"가 끝나는 위치
        });
      });

      // When: "echo" 타입으로 자르기 실행
      act(() => {
        result.current.handleSplitSegment("echo");
      });

      // Then: 배열이 3등분으로 쪼개져야 함
      const newSegments = result.current.lyrics[0].segments;
      expect(newSegments).toHaveLength(3);
      expect(newSegments[0].text).toBe("첫 ");
      expect(newSegments[1].text).toBe("번째");
      expect(newSegments[1].isEcho).toBe(true); // echo옵션을 주었으므로
      expect(newSegments[2].text).toBe(" 가사 라인입니다");

      // Cross-check: 각 요소 분할 합이 원본 길이랑 같은지 검증
      const totalText = newSegments.reduce((acc, curr) => acc + curr.text, "");
      expect(totalText).toBe("첫 번째 가사 라인입니다");

      // 작업 완료 후 툴바는 해제되어야 함
      expect(result.current.toolbar).toBeNull();
    });
  });

  describe("applyRowOffset (Range/Boundary)", () => {
    it("선택된 가사 행의 시간(인덱스 위치) 만 오프셋이 반영되어야 하고, 결과가 음수일 경우 안전하게 0초를 유지해야 한다", () => {
      const { result } = renderHook(() => useAdminEditor(mockSong, saveSongData));

      // 현재 선택된 인덱스는 0번 초기 상태. 시간이 10.
      act(() => {
        result.current.applyRowOffset(5.5);
      });
      expect(result.current.lyrics[0].startTime).toBe(15.5); // 정상 연산

      act(() => {
        result.current.applyRowOffset(-25); // 15.5 - 25 = 음수 -> 0
      });
      expect(result.current.lyrics[0].startTime).toBe(0); // 경계값 방어 성공
    });
  });

  describe("handleSave (Inverse / Error 처리)", () => {
    it("작업본 확인 중 저장을 차단하고 교체를 한 번에 되돌리거나 다시 실행한다", async () => {
      const handle = createRef<GuideDraftHandle>();
      const version = { guideId: mockSong.id, lockVersion: 4 };
      const { result, rerender } = renderHook(
        ({ saveBlocked }) =>
          useAdminEditor({ ...mockSong, draft: { handle, saveBlocked } }, saveSongData),
        { initialProps: { saveBlocked: true } },
      );
      act(() => result.current.applyRowOffset(0.1));
      await act(() => result.current.handleSave());
      expect(saveSongData).not.toHaveBeenCalled();
      const local = handle.current?.readLyrics();
      const latest = [{ ...mockSong.lyrics[0], startTime: 3.141 }];
      act(() => handle.current?.acceptSnapshot(latest, version, true));
      expect(result.current.lyrics).toEqual(latest);
      expect(result.current.isDirty).toBe(false);
      act(() => result.current.undo());
      expect(result.current.lyrics).toEqual(local);
      expect(result.current.isDirty).toBe(true);
      act(() => result.current.redo());
      expect(result.current.lyrics).toEqual(latest);
      expect(result.current.isDirty).toBe(false);
      rerender({ saveBlocked: false });
      saveSongData.mockResolvedValueOnce({
        id: mockSong.id,
        guideWrite: { ...version, lockVersion: 5 },
      });
      await act(() => result.current.handleSave());
      expect(saveSongData.mock.calls[0][1].guideWrite).toEqual(version);
      expect(mockToastSuccess).toHaveBeenCalledWith(
        expect.stringContaining("공개 상태는 바뀌지 않습니다"),
      );
    });
    it("저장 중의 새 입력을 보존하고 다음 저장 성공 후 변경 표시를 지운다", async () => {
      let finish!: (value: { id: string }) => void;
      saveSongData.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
      const { result } = renderHook(() => useAdminEditor(mockSong, saveSongData));
      act(() => result.current.applyRowOffset(0.1));
      let saving!: Promise<void>;
      act(() => {
        saving = result.current.handleSave();
      });
      act(() => {
        result.current.applyRowOffset(0.2);
        result.current.handleYoutubeIdChange({ target: { value: "abcdefghijk" } } as never);
      });
      await act(async () => {
        finish({ id: mockSong.id });
        await saving;
      });
      expect(result.current.lyrics[0].startTime).toBe(10.3);
      expect(result.current.youtubeId).toBe("abcdefghijk");
      expect(result.current.isDirty).toBe(true);
      saveSongData.mockResolvedValueOnce({ id: mockSong.id });
      await act(() => result.current.handleSave());
      expect(result.current.isDirty).toBe(false);
      act(() => result.current.undo());
      expect(result.current.lyrics[0].startTime).toBe(10.1);
      expect(result.current.isDirty).toBe(true);
    });
    it("작업본 요청 직후 추가 편집이 있으면 확인한 버전의 가사만 저장 기준으로 삼는다", async () => {
      const handle = createRef<GuideDraftHandle>();
      const { result } = renderHook(() =>
        useAdminEditor({ ...mockSong, draft: { handle, saveBlocked: false } }, saveSongData),
      );
      act(() => result.current.applyRowOffset(0.15));
      const submitted = result.current.lyrics;
      act(() => result.current.applyRowOffset(0.2));
      const current = result.current.lyrics;
      const version = { guideId: mockSong.id, lockVersion: 8 };
      act(() => handle.current?.acceptSnapshot(submitted, version, false));
      expect(result.current.lyrics).toEqual(current);
      expect(result.current.isDirty).toBe(true);
      act(() => result.current.undo());
      expect(result.current.lyrics).toEqual(submitted);
      expect(result.current.isDirty).toBe(false);
      expect(saveSongData).not.toHaveBeenCalled();
    });
    it("연속 저장은 응답 버전을 쓰고 충돌 뒤에는 입력과 원래 버전을 유지한다", async () => {
      const guideWrite = { guideId: mockSong.id, lockVersion: 1 };
      const { result, rerender } = renderHook(
        ({ version }) =>
          useAdminEditor(
            {
              ...mockSong,
              guideWrite: { ...guideWrite, lockVersion: version },
            },
            saveSongData,
          ),
        { initialProps: { version: 1 } },
      );
      saveSongData.mockResolvedValueOnce({
        id: mockSong.id,
        guideWrite: { ...guideWrite, lockVersion: 2 },
      });
      await act(() => result.current.handleSave());
      expect(saveSongData.mock.calls[0][1].guideWrite).toEqual(guideWrite);
      act(() => result.current.applyRowOffset(0.3));
      const draft = result.current.lyrics;
      saveSongData.mockRejectedValueOnce(new Error("CHEER_GUIDE_CONFLICT"));
      await act(() => result.current.handleSave());
      expect(result.current.lyrics).toEqual(draft);
      expect(saveSongData.mock.calls[1][1].guideWrite.lockVersion).toBe(2);
      rerender({ version: 10 });
      saveSongData.mockResolvedValueOnce({
        id: mockSong.id,
        guideWrite: { ...guideWrite, lockVersion: 3 },
      });
      await act(() => result.current.handleSave());
      expect(saveSongData.mock.calls[2][1]).toMatchObject({
        lyrics: draft,
        guideWrite: { ...guideWrite, lockVersion: 2 },
      });
    });

    it("성공은 toast로 알리고 실패 UX는 MutationCache에 위임한다", async () => {
      const { result } = renderHook(() => useAdminEditor(mockSong, saveSongData));

      // Success 케이스
      vi.mocked(saveSongData).mockResolvedValueOnce({ id: mockSong.id });

      await act(async () => {
        await result.current.handleSave();
      });

      expect(saveSongData).toHaveBeenCalled();
      expect(mockToastSuccess).toHaveBeenCalledWith("저장되었습니다.");

      // Error 케이스
      vi.mocked(saveSongData).mockRejectedValueOnce(new Error("Network Timeout"));

      await act(async () => {
        await result.current.handleSave();
      });

      expect(mockToastError).not.toHaveBeenCalled();
    });
  });
});

it("빈 노트 초안은 보존하며 계약을 만족하기 전에는 저장 요청을 보내지 않는다", async () => {
  saveSongData.mockClear();
  const { result } = renderHook(() =>
    useAdminEditor(
      {
        id: "019a0170-0000-7000-8000-000000000001",
        title: "검증",
        youtubeId: "abcdefghijk",
        lyrics: [],
      },
      saveSongData,
    ),
  );
  act(() => {
    result.current.editNote({ type: "add", lane: "extra", time: 3, text: "" });
  });
  await act(async () => {
    await result.current.handleSave();
  });
  expect(saveSongData).not.toHaveBeenCalled();
  expect(result.current.lyrics[0].segments[0].text).toBe("");
  expect(result.current.isDirty).toBe(true);
});

it("여러 조각에 걸친 선택을 한 조각의 문자 offset으로 잘못 적용하지 않는다", () => {
  const first = document.createElement("span"),
    second = document.createElement("span");
  for (const [index, element] of [first, second].entries()) {
    element.setAttribute("data-line", "0");
    element.setAttribute("data-seg", String(index));
    element.textContent = "선택한 내용";
  }
  const range = vi.fn();
  const spy = vi.spyOn(window, "getSelection").mockReturnValue({
    isCollapsed: false,
    anchorNode: first.firstChild,
    focusNode: second.firstChild,
    anchorOffset: 2,
    focusOffset: 5,
    getRangeAt: range,
  } as unknown as Selection);
  try {
    const { result } = renderHook(() =>
      useAdminEditor(
        { id: "019a0170-0000-7000-8000-000000000001", title: "곡", youtubeId: "video", lyrics: [] },
        saveSongData,
      ),
    );
    act(() => result.current.handleMouseUpText({} as never, 0));
    expect(result.current.toolbar).toBeNull();
    expect(range).not.toHaveBeenCalled();
  } finally {
    spy.mockRestore();
  }
});
