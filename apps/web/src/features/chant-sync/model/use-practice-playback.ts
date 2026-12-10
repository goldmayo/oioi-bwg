import { useCallback, useState } from "react";

import type { YouTubePlayerInstance } from "@/shared/model/youtube";

export function usePracticePlayback(player: YouTubePlayerInstance | null, isAdPlaying: boolean) {
  const [metadata, setMetadata] = useState({ duration: 0, rates: [1], rate: 1 });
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

  return {
    ready,
    onReady,
    rates: metadata.rates,
    rate: metadata.rate,
    setRate: (rate: number) => {
      if (!isAdPlaying && metadata.rates.includes(rate)) player?.setPlaybackRate(rate);
    },
    onRateChange: (rate: number) => setMetadata((previous) => ({ ...previous, rate })),
    onTimeUpdate: () => {
      if (!ready && player) readMetadata();
    },
    onStateChange: readMetadata,
  };
}
