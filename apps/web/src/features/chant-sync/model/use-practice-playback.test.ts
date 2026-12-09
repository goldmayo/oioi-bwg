import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { parsePracticeTime } from "../lib/practice-range";

import { usePracticePlayback } from "./use-practice-playback";

afterEach(cleanup);
function fixture() {
  let time = 100;
  let state = 1;
  let duration = 180;
  let id = "video";
  const player = {
    getCurrentTime: () => time,
    getDuration: () => duration,
    getVideoData: () => ({ video_id: id, author: "", title: "" }),
    getPlayerState: () => state,
    getAvailablePlaybackRates: () => [0.5, 1, 1.5],
    getPlaybackRate: () => 1,
    setPlaybackRate: vi.fn(),
    seekTo: vi.fn(),
    playVideo: vi.fn(),
    pauseVideo: vi.fn(),
    destroy: vi.fn(),
  };
  return {
    player,
    setTime: (value: number) => {
      time = value;
    },
    setState: (value: number) => {
      state = value;
    },
    setDuration: (value: number) => {
      duration = value;
    },
    setId: (value: string) => {
      id = value;
    },
  };
}
it("지원 배속만 요청하고 실제 변경 이벤트가 오면 표시값을 바꾼다", () => {
  const { player } = fixture();
  const { result } = renderHook(() => usePracticePlayback(player, "video", false));
  act(() => result.current.onReady(player));
  act(() => result.current.setRate(0.5));
  expect(player.setPlaybackRate).toHaveBeenCalledWith(0.5);
  expect(result.current.rate).toBe(1);
  act(() => result.current.onRateChange(0.5));
  expect(result.current.rate).toBe(0.5);
  act(() => result.current.setRate(2));
  expect(player.setPlaybackRate).toHaveBeenCalledTimes(1);
});
it("새 구간을 켜면 범위 밖의 현재 시각을 시작점으로 옮기고 끝에서 한 번만 되돌린다", () => {
  const { player } = fixture();
  const { result } = renderHook(() => usePracticePlayback(player, "video", false));
  act(() => result.current.onReady(player));
  act(() => {
    result.current.setRange(84, 96);
    result.current.setLoop(true, { start: 84, end: 96 });
  });
  expect(player.seekTo).toHaveBeenLastCalledWith(84, true);
  player.seekTo.mockClear();
  act(() => {
    result.current.onTimeUpdate(96);
    result.current.onTimeUpdate(96.2);
  });
  expect(player.seekTo).toHaveBeenCalledTimes(1);
  act(() => result.current.onTimeUpdate(84));
  act(() => result.current.onTimeUpdate(96));
  expect(player.seekTo).toHaveBeenCalledTimes(2);
});
it("광고 감지·다른 영상·길이 변화·일시 정지 중에는 반복 seek를 하지 않는다", () => {
  const f = fixture();
  const { result, rerender } = renderHook(({ ad }) => usePracticePlayback(f.player, "video", ad), {
    initialProps: { ad: false },
  });
  act(() => result.current.onReady(f.player));
  act(() => {
    result.current.setRange(10, 20);
    result.current.setLoop(true, { start: 10, end: 20 });
  });
  f.player.seekTo.mockClear();
  rerender({ ad: true });
  act(() => result.current.onTimeUpdate(20));
  rerender({ ad: false });
  f.setId("other");
  act(() => result.current.onTimeUpdate(20));
  f.setId("video");
  f.setDuration(30);
  act(() => result.current.onTimeUpdate(20));
  f.setDuration(180);
  f.setState(2);
  act(() => result.current.onTimeUpdate(20));
  expect(f.player.seekTo).not.toHaveBeenCalled();
});
it("일시 정지 중 설정은 재생을 강요하지 않고 잘못된 구간은 거부한다", () => {
  const f = fixture();
  f.setState(2);
  const { result } = renderHook(() => usePracticePlayback(f.player, "video", false));
  act(() => result.current.onReady(f.player));
  act(() => result.current.setRange(90, 20));
  expect(result.current.range).toEqual({ start: 0, end: 180 });
  act(() => {
    result.current.setRange(84, 96);
    result.current.setLoop(true, { start: 84, end: 96 });
  });
  expect(f.player.seekTo).not.toHaveBeenCalled();
  expect(f.player.playVideo).not.toHaveBeenCalled();
  f.setState(1);
  act(() => result.current.onStateChange(1));
  expect(f.player.seekTo).toHaveBeenLastCalledWith(84, true);
});
it("분:초를 해석하고 잘못된 초와 음수는 거부한다", () => {
  expect(parsePracticeTime("1:24")).toBe(84);
  expect(parsePracticeTime("84")).toBe(84);
  expect(parsePracticeTime("1:70")).toBeNull();
  expect(parsePracticeTime("-2")).toBeNull();
});
