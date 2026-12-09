import { useCallback, useRef, useState } from "react";

import type { YouTubePlayerInstance } from "@/shared/model/youtube";

export function usePracticePlayback(
  player: YouTubePlayerInstance | null,
  videoId: string,
  isAdPlaying: boolean,
) {
  const [metadata, setMetadata] = useState({ duration: 0, rates: [1], rate: 1 });
  const [range, setRange] = useState({ start: 0, end: null as number | null });
  const [enabled, setEnabled] = useState(false);
  const seeking = useRef(false);
  const end = range.end ?? metadata.duration;
  const ready = !!player && metadata.duration > 0;

  const onReady = useCallback((target: YouTubePlayerInstance | null) => {
    if (!target) {
      setMetadata({ duration: 0, rates: [1], rate: 1 });
      return;
    }
    const duration = target.getDuration?.() ?? 0;
    const rates = target.getAvailablePlaybackRates?.() ?? [1];
    const rate = target.getPlaybackRate?.() ?? 1;
    setMetadata((previous) =>
      previous.duration === duration &&
      previous.rate === rate &&
      previous.rates.join() === rates.join()
        ? previous
        : { duration, rates: rates.length ? rates : [1], rate },
    );
  }, []);
  const readMetadata = () => onReady(player);

  const onTimeUpdate = (time: number) => {
    if (!ready && player) readMetadata();
    if (!enabled || !player || isAdPlaying || !ready || end <= range.start) return;
    if (time < end - 0.3) seeking.current = false;
    const identity = player.getVideoData?.()?.video_id;
    const duration = player.getDuration();
    if (identity !== videoId || Math.abs(duration - metadata.duration) > 2) return;
    if (time >= end && !seeking.current && player.getPlayerState() === 1) {
      seeking.current = true;
      player.seekTo(range.start, true);
    }
  };
  const onStateChange = (state: number) => {
    readMetadata();
    if (
      state === 1 &&
      enabled &&
      player &&
      !isAdPlaying &&
      ready &&
      player.getVideoData?.()?.video_id === videoId &&
      Math.abs(player.getDuration() - metadata.duration) < 2 &&
      (player.getCurrentTime() < range.start || player.getCurrentTime() >= end)
    ) {
      seeking.current = true;
      player.seekTo(range.start, true);
    }
    if (
      state === 0 &&
      enabled &&
      player &&
      !isAdPlaying &&
      end >= metadata.duration - 0.2 &&
      player.getVideoData?.()?.video_id === videoId &&
      Math.abs(player.getDuration() - metadata.duration) < 2
    ) {
      player.seekTo(range.start, true);
      player.playVideo();
    }
  };
  const setLoop = (next: boolean, nextRange = { start: range.start, end }) => {
    setEnabled(next);
    seeking.current = false;
    if (
      next &&
      player &&
      !isAdPlaying &&
      player.getPlayerState() === 1 &&
      (player.getCurrentTime() < nextRange.start || player.getCurrentTime() >= nextRange.end)
    )
      player.seekTo(nextRange.start, true);
  };
  return {
    ready,
    onReady,
    duration: metadata.duration,
    rates: metadata.rates,
    rate: metadata.rate,
    range: { start: range.start, end },
    enabled,
    setLoop,
    setRange: (start: number, end: number) => {
      if (start >= 0 && end > start && end <= metadata.duration) {
        seeking.current = false;
        setRange({ start, end });
      }
    },
    setRate: (rate: number) => {
      if (!isAdPlaying && metadata.rates.includes(rate)) player?.setPlaybackRate(rate);
    },
    onRateChange: (rate: number) => setMetadata((previous) => ({ ...previous, rate })),
    currentTime: () => player?.getCurrentTime() ?? 0,
    onTimeUpdate,
    onStateChange,
  };
}
