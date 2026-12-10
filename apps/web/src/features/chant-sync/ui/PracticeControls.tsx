import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";

import type { usePracticePlayback } from "../model/use-practice-playback";

export function PracticeControls({
  playback,
}: {
  playback: ReturnType<typeof usePracticePlayback>;
}) {
  return (
    <section aria-label="재생 배속" className="border-t px-4 py-3 md:px-5">
      <Select
        value={String(playback.rate)}
        onValueChange={(value) => playback.setRate(Number(value))}
        disabled={!playback.ready || playback.rates.length < 2}
      >
        <SelectTrigger
          aria-label="재생 배속"
          className="border-border h-11 min-w-28 bg-transparent shadow-none dark:bg-transparent"
        >
          <span>
            배속 <SelectValue />
          </span>
        </SelectTrigger>
        <SelectContent position="popper" align="start">
          {playback.rates.map((rate) => (
            <SelectItem key={rate} value={String(rate)} className="min-h-11">
              {rate.toFixed(2).replace(/0$/, "")}×
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </section>
  );
}
