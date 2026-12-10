import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { usePracticePlayback } from "./use-practice-playback";

afterEach(cleanup);
function fixture() {
  return {
    getCurrentTime: () => 100,
    getDuration: () => 180,
    getVideoData: () => ({ video_id: "video", author: "", title: "" }),
    getPlayerState: () => 1,
    getAvailablePlaybackRates: () => [0.5, 1, 1.5],
    getPlaybackRate: () => 1,
    setPlaybackRate: vi.fn(),
    seekTo: vi.fn(),
    playVideo: vi.fn(),
    pauseVideo: vi.fn(),
    destroy: vi.fn(),
  };
}
it("지원 배속만 요청하고 실제 변경 이벤트가 오면 표시값을 바꾼다", () => {
  const player = fixture();
  const { result } = renderHook(() => usePracticePlayback(player, false));
  act(() => result.current.onReady(player));
  act(() => result.current.setRate(0.5));
  expect(player.setPlaybackRate).toHaveBeenCalledWith(0.5);
  expect(result.current.rate).toBe(1);
  act(() => result.current.onRateChange(0.5));
  expect(result.current.rate).toBe(0.5);
  act(() => result.current.setRate(2));
  expect(player.setPlaybackRate).toHaveBeenCalledTimes(1);
});
it("광고 감지 중에는 배속 변경을 요청하지 않는다", () => {
  const player = fixture();
  const { result, rerender } = renderHook(({ ad }) => usePracticePlayback(player, ad), {
    initialProps: { ad: true },
  });
  act(() => result.current.onReady(player));
  act(() => result.current.setRate(0.5));
  expect(player.setPlaybackRate).not.toHaveBeenCalled();
  rerender({ ad: false });
  act(() => result.current.setRate(0.5));
  expect(player.setPlaybackRate).toHaveBeenCalledWith(0.5);
});
it("재생 시점과 상태가 바뀌어도 영상을 되감거나 다시 재생하지 않는다", () => {
  const player = fixture();
  const { result } = renderHook(() => usePracticePlayback(player, false));
  act(() => result.current.onReady(player));
  act(() => result.current.onTimeUpdate());
  act(() => result.current.onStateChange());
  expect(player.seekTo).not.toHaveBeenCalled();
  expect(player.playVideo).not.toHaveBeenCalled();
});
