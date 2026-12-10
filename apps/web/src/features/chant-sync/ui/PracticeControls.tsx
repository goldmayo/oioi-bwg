import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";

import type { usePracticePlayback } from "../model/use-practice-playback";

export function PracticeControls({
  playback,
}: {
  playback: ReturnType<typeof usePracticePlayback>;
}) {
  return (
    <section aria-label="재생 배속" className="border-t px-4 py-1 md:px-5">
      <Select
        value={String(playback.rate)}
        onValueChange={(value) => playback.setRate(Number(value))}
        disabled={!playback.ready || playback.rates.length < 2}
      >
        <SelectTrigger
          aria-label="재생 배속"
          className="min-h-11 w-full rounded-lg border-0 bg-transparent px-3 shadow-none dark:bg-transparent [&>svg]:-rotate-90 [&>svg]:opacity-100"
        >
          <span className="font-medium">재생 속도</span>
          <span className="text-muted-foreground ml-auto tabular-nums">
            <SelectValue />
          </span>
        </SelectTrigger>
        <SelectContent
          position="popper"
          align="end"
          collisionPadding={12}
          className="w-64 max-w-[calc(100vw-2rem)] rounded-xl border-0 p-1.5 shadow-lg motion-reduce:animate-none! motion-reduce:transition-none! [&>div]:min-w-0"
        >
          {playback.rates.map((rate) => (
            <SelectItem
              key={rate}
              value={String(rate)}
              className="min-h-11 rounded-lg pr-3 pl-10 [&>[data-slot=select-item-indicator]]:right-auto [&>[data-slot=select-item-indicator]]:left-3"
            >
              {rate.toFixed(2).replace(/0$/, "")}×
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </section>
  );
}
