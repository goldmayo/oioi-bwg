import { cn } from "@/shared/lib/utils";

import styles from "./lyrics-viewer.module.css";

export function LyricsViewerSkeleton() {
  return (
    <div
      className="bg-background mx-auto w-full max-w-[1360px] md:px-9"
      role="status"
      aria-label="응원법을 불러오는 중"
    >
      <div
        aria-hidden="true"
        className={cn(
          "flex flex-col overflow-hidden motion-safe:animate-pulse lg:flex-row",
          styles.viewer,
        )}
      >
        <div
          className={cn(
            "border-border w-full shrink-0 border-b lg:h-full lg:w-[48%] lg:border-b-0",
            styles.media,
          )}
        >
          <div className={styles.mediaContent}>
            <div className="bg-muted aspect-video max-h-[28svh] w-full lg:max-h-none" />
            <div className="flex items-start gap-2 px-4 py-2.5 md:px-5 md:py-4">
              <div className="min-w-0 flex-1">
                <div className="bg-muted h-[25px] w-3/4 rounded md:h-[30px] lg:h-[35px]" />
                <div className="bg-muted mt-1 h-5 w-24 max-w-full rounded" />
              </div>
              <div className="bg-muted h-11 w-[88px] shrink-0 rounded" />
            </div>
          </div>
        </div>
        <div className="min-h-0 min-w-0 flex-1 overflow-hidden px-5 md:px-6">
          <div className="mx-auto max-w-3xl space-y-0.5 pt-4 lg:space-y-2 lg:pt-12">
            {Array.from({ length: 8 }, (_, index) => (
              <div
                key={index}
                className="flex items-center py-1.5 text-xl leading-relaxed md:text-2xl lg:justify-center lg:py-1 lg:text-[26px] xl:text-3xl"
              >
                <div className={cn("bg-muted rounded", index % 2 === 0 ? "w-3/4" : "w-1/2")}>
                  &nbsp;
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
