import { useEffect, useId } from "react";
import { useForm } from "react-hook-form";
import { Clock3 } from "lucide-react";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Switch } from "@/shared/ui/switch";

import { parsePracticeTime, practiceTime } from "../lib/practice-range";
import type { usePracticePlayback } from "../model/use-practice-playback";

export function PracticeControls({
  playback,
}: {
  playback: ReturnType<typeof usePracticePlayback>;
}) {
  const id = useId();
  const {
    register,
    handleSubmit,
    reset,
    setValue,
    getValues,
    formState: { errors, isDirty },
  } = useForm<{ start: string; end: string }>({
    defaultValues: { start: "0:00", end: "" },
    mode: "onBlur",
  });
  useEffect(() => {
    if (playback.duration > 0 && !isDirty)
      reset({ start: practiceTime(playback.range.start), end: practiceTime(playback.range.end) });
  }, [playback.duration, playback.range.start, playback.range.end, isDirty, reset]);
  const commit = (values: { start: string; end: string }) => {
    const start = parsePracticeTime(values.start);
    const end = parsePracticeTime(values.end);
    if (start !== null && end !== null) {
      playback.setRange(start, end);
      return { start, end };
    }
    return null;
  };
  const error = errors.start?.message ?? errors.end?.message;
  return (
    <section aria-label="응원 연습 도구" className="border-t px-4 py-3 md:px-5">
      <div className="mb-3 flex items-center justify-between gap-3">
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
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
          구간 반복
          <Switch
            className="data-[state=checked]:bg-qwer-e"
            checked={playback.enabled}
            onCheckedChange={(checked) => {
              if (checked) {
                void handleSubmit((values) => {
                  const range = commit(values);
                  if (range) playback.setLoop(true, range);
                })();
              } else playback.setLoop(false);
            }}
            disabled={!playback.ready}
          />
        </label>
      </div>
      <form
        onSubmit={handleSubmit(commit)}
        className="grid grid-cols-2 gap-2"
        aria-label="반복 구간 설정"
      >
        {(["start", "end"] as const).map((field) => (
          <div
            key={field}
            className="bg-muted/30 focus-within:border-primary flex min-w-0 items-center gap-1 rounded-lg border px-2"
          >
            <label htmlFor={`${id}-${field}`} className="text-muted-foreground text-xs">
              {field === "start" ? "시작" : "끝"}
            </label>
            <Input
              id={`${id}-${field}`}
              aria-invalid={!!errors[field]}
              aria-describedby={error ? `${id}-error` : undefined}
              disabled={!playback.ready}
              autoComplete="off"
              placeholder="0:00"
              className="h-11 min-w-0 flex-1 border-0 bg-transparent px-0 text-center text-base tabular-nums shadow-none focus-visible:ring-0 dark:bg-transparent"
              {...register(field, {
                onChange: () => playback.setLoop(false),
                onBlur: () => void handleSubmit(commit)(),
                validate: (value) => {
                  const seconds = parsePracticeTime(value);
                  if (seconds === null) return "시각을 분:초로 입력해 주세요.";
                  if (
                    field === "end" &&
                    (seconds <= (parsePracticeTime(getValues("start")) ?? 0) ||
                      seconds > playback.duration)
                  )
                    return "끝 시각은 시작 뒤, 영상 길이 안으로 정해 주세요.";
                  return true;
                },
              })}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8 shrink-0"
              aria-label={`현재 시각을 ${field === "start" ? "시작" : "끝"}으로 설정`}
              title="현재 재생 시각으로 설정"
              disabled={!playback.ready}
              onClick={() => {
                playback.setLoop(false);
                setValue(field, practiceTime(playback.currentTime()), { shouldDirty: true });
                void handleSubmit(commit)();
              }}
            >
              <Clock3 aria-hidden="true" className="size-3.5" />
            </Button>
          </div>
        ))}
        <button type="submit" className="sr-only" tabIndex={-1}>
          반복 구간 적용
        </button>
      </form>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-destructive mt-2 text-xs">
          {error}
        </p>
      )}
    </section>
  );
}
