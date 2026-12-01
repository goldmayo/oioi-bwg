"use client";

import { Fragment, useRef, useState } from "react";
import { useGSAP } from "@gsap/react";
import type { LyricLine, PublishedCheerGuide } from "@oioi-bwg/contracts/song";
import { cva } from "class-variance-authority";
import gsap from "gsap";
import { ScrollToPlugin } from "gsap/ScrollToPlugin";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";

import type { Album } from "@/entities/album";

import { analytics } from "@/shared/lib/analytics";
import { cn } from "@/shared/lib/utils";
import { useAdWatcher } from "@/shared/model/useAdWatcher";
import type { YouTubePlayerInstance } from "@/shared/model/youtube";
import { YouTubePlayer } from "@/shared/ui/YouTubePlayer";

import { getLyricsPosition } from "../lib/lyrics-position";
import { usePublishedGuide } from "../model/use-published-guide";

import { CheerGuideInfo } from "./CheerGuideInfo";

import styles from "./lyrics-viewer.module.css";

gsap.registerPlugin(ScrollToPlugin);
const emptyLyrics: LyricLine[] = [];

interface LyricsViewerClientProps {
  song: {
    id: string;
    title: string;
    youtubeId: string;
    lyrics: LyricLine[];
    cheerGuides?: PublishedCheerGuide[];
    hasOfficialCheer?: boolean;
  };
  album?: Album;
}

export function LyricsViewerClient({ song, album }: LyricsViewerClientProps) {
  const [player, setPlayer] = useState<YouTubePlayerInstance | null>(null);
  const { selectedGuide, setGuideId } = usePublishedGuide(song.cheerGuides);
  const lyrics =
    song.cheerGuides === undefined ? song.lyrics : (selectedGuide?.lyrics ?? emptyLyrics);
  const [cursor, setCursor] = useState<{
    lyrics: LyricLine[] | null;
    line: number;
    segment: number;
  }>({ lyrics: null, line: -1, segment: -1 });
  const currentIndex = cursor.lyrics === lyrics ? cursor.line : -1;
  const activeSegmentIndex = cursor.lyrics === lyrics ? cursor.segment : -1;
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // 광고 감시 훅 연동
  const isAdPlaying = useAdWatcher(player, song.youtubeId);

  const [isSharing, setIsSharing] = useState(false);
  const handleShare = async () => {
    if (isSharing) return;
    setIsSharing(true);
    try {
      const url = new URL(window.location.href);
      if (selectedGuide) url.searchParams.set("guide", selectedGuide.id);
      else url.searchParams.delete("guide");
      if (typeof navigator.share === "function") {
        try {
          await navigator.share({ title: `${song.title} 응원법`, url: url.href });
        } catch (error) {
          if (
            !(
              typeof error === "object" &&
              error !== null &&
              "name" in error &&
              error.name === "AbortError"
            )
          )
            toast.error("공유하지 못했어요. 다시 시도해 주세요.");
        }
        return;
      }
      await navigator.clipboard.writeText(url.href);
      toast("응원법 링크를 복사했어요.");
    } catch {
      toast.error("링크를 복사하지 못했어요. 다시 시도해 주세요.");
    } finally {
      setIsSharing(false);
    }
  };

  const handleLyricClick = (line: LyricLine) => {
    player?.seekTo(line.startTime, true);
    if (player && !isAdPlaying) updatePosition(lyrics, line.startTime);
    const fullText = line.segments.map((s) => s.text).join(" ");
    analytics.trackLyricClick(song.title, fullText, line.startTime);
  };

  /**
   * 유튜브 재생 시간 업데이트 콜백
   * 라인 레벨 + isExtra 라인은 세그먼트 레벨까지 추적
   */
  const updatePosition = (lines: LyricLine[], time: number) => {
    const { line, segment } = getLyricsPosition(lines, time);
    setCursor((previous) =>
      previous.lyrics === lines && previous.line === line && previous.segment === segment
        ? previous
        : { lyrics: lines, line, segment },
    );
  };
  const handleTimeUpdate = (time: number) => {
    if (!isAdPlaying) updatePosition(lyrics, time);
  };
  const handleGuideChange = (id: string) => {
    const next = song.cheerGuides?.find((guide) => guide.id === id);
    if (!next) return;
    if (!isAdPlaying) updatePosition(next.lyrics, player?.getCurrentTime() ?? 0);
    void setGuideId(id);
  };

  /**
   * 현재 줄을 가사 영역의 가운데에 맞춘다.
   */
  useGSAP(() => {
    if (currentIndex >= 0 && lineRefs.current[currentIndex] && scrollContainerRef.current) {
      const target = lineRefs.current[currentIndex];
      const container = scrollContainerRef.current;

      if (!target || !container) return;

      const bounds = container.getBoundingClientRect();
      const bottomSpace =
        parseFloat(getComputedStyle(container).getPropertyValue("--lyrics-bottom-space")) || 0;
      const visibleTop = Math.max(bounds.top, 0);
      const visibleBottom = Math.min(bounds.bottom, window.innerHeight - bottomSpace);
      const topOffset = Math.max(
        0,
        visibleTop - bounds.top + (visibleBottom - visibleTop - target.offsetHeight) / 2,
      );

      gsap.to(container, {
        scrollTo: {
          y: target,
          offsetY: topOffset,
          autoKill: false,
        },
        duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 0.45,
        ease: "power2.out",
      });
    }
  }, [currentIndex, lyrics]);

  /**
   * isExtra 세그먼트 활성화 시 Pop & Glow 애니메이션
   * className 셀렉터 방식으로 특정 세그먼트 span을 타겟황니다.
   */
  useGSAP(() => {
    if (
      activeSegmentIndex < 0 ||
      currentIndex < 0 ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const selector = `.seg-${currentIndex}-${activeSegmentIndex}`;
    gsap.fromTo(
      selector,
      { scale: 1, y: 0, filter: "brightness(1)" },
      {
        scale: 1.02,
        duration: 0.09,
        yoyo: true,
        repeat: 1,
        ease: "power2.out",
      },
    );
  }, [currentIndex, activeSegmentIndex, lyrics]);

  return (
    <div
      className={cn(
        "text-foreground mx-auto grid w-full max-w-7xl gap-6 px-5 py-6 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] md:gap-8 md:px-9 md:py-8",
        styles.viewer,
      )}
    >
      <div className="text-muted-foreground flex min-h-8 items-center gap-2 text-xs md:col-span-2">
        <Link
          href="/chants"
          className="focus-visible:outline-ring inline-flex min-h-8 items-center hover:underline focus-visible:outline-2"
        >
          응원법
        </Link>
        <ChevronRight className="size-3" aria-hidden="true" />
        <span>{song.title}</span>
      </div>
      <section aria-label="영상과 곡 정보" className="min-w-0 md:min-h-0 md:overflow-y-auto">
        <div className="aspect-[4/3] max-h-[32svh] w-full overflow-hidden rounded-xl bg-black md:aspect-[5/4] md:max-h-none">
          <YouTubePlayer
            key={song.youtubeId}
            videoId={song.youtubeId}
            posterUrl={album?.imgUrl}
            onTimeUpdate={handleTimeUpdate}
            onPlayerReady={setPlayer}
            className="aspect-auto h-full border-0"
          />
        </div>
        <CheerGuideInfo
          title={song.title}
          album={album}
          guides={song.cheerGuides ?? []}
          selected={selectedGuide ?? undefined}
          onSelect={handleGuideChange}
          onShare={handleShare}
          isSharing={isSharing}
        />
      </section>

      <section
        className="bg-card flex min-h-0 flex-col overflow-hidden rounded-xl"
        aria-labelledby="guide-lines-title"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-4">
          <h2 id="guide-lines-title" className="text-sm font-semibold">
            함께 외칠 부분
          </h2>
          <span className="text-muted-foreground text-xs">
            구절을 누르면 해당 부분으로 이동해요.
          </span>
        </div>
        <div
          ref={scrollContainerRef}
          role="region"
          aria-label="응원법 가사"
          tabIndex={0}
          className={cn(
            "focus-visible:outline-ring min-h-0 overflow-x-hidden overflow-y-auto px-4 focus-visible:outline-2 focus-visible:outline-offset-[-2px] md:px-7",
            styles.lyrics,
          )}
        >
          <div className="mx-auto max-w-3xl pt-6 md:pt-8">
            {/* 가사 목록 */}
            <div className="space-y-1 text-center text-xl leading-relaxed md:text-2xl">
              {lyrics.map((line, index) => (
                <LyricLineItem
                  key={index}
                  line={line}
                  index={index}
                  isActive={index === currentIndex}
                  activeSeg={activeSegmentIndex}
                  onLineRef={(el) => {
                    lineRefs.current[index] = el;
                  }}
                  onClick={() => handleLyricClick(line)}
                />
              ))}
              {lyrics.length === 0 && (
                <p className="text-muted-foreground text-base leading-relaxed font-medium">
                  아직 공개된 응원법이 없어요.
                </p>
              )}
            </div>

            {/* [Bottom Spacer] 마지막 가사가 중앙에 올 수 있도록 공간 확보 */}
            <div className="h-[50vh]" />
          </div>
        </div>
      </section>
    </div>
  );
}

// ----------------------------------------------------------------------
// 로컬 컴포넌트 & CVA (Class Variance Authority) 스타일 정의
// ----------------------------------------------------------------------

const lyricContainerVariants = cva("transition-colors", {
  variants: {
    variant: {
      extra: "inline-flex flex-wrap gap-x-2 font-extrabold",
      normal: "font-bold tracking-tight",
    },
    isActive: {
      true: "",
      false: "",
    },
  },
  compoundVariants: [
    { variant: "normal", isActive: true, className: "text-foreground" },
    { variant: "normal", isActive: false, className: "text-muted-foreground" },
    { variant: "extra", className: "text-qwer-e" },
  ],
});

const lyricSegmentVariants = cva("transition-colors", {
  variants: {
    variant: {
      extra: "inline-block duration-100",
      normal: "wrap-break-word whitespace-pre-wrap",
    },
    colorState: {
      default: "",
      extraTarget: "underline underline-offset-4",
      extraUntarget: "",
      echo: "text-qwer-r decoration-current/35 underline underline-offset-4",
      cheer: "text-qwer-bwg decoration-current/35 underline underline-offset-4",
    },
  },
});

interface LyricLineItemProps {
  line: LyricLine;
  index: number;
  isActive: boolean;
  activeSeg: number;
  onLineRef: (el: HTMLButtonElement | null) => void;
  onClick: () => void;
}

function LyricLineItem({
  line,
  index,
  isActive,
  activeSeg,
  onLineRef,
  onClick,
}: LyricLineItemProps) {
  const variantType = line.isExtra ? "extra" : "normal";
  const groups: number[][] = [];
  line.segments.forEach((segment, index) => {
    const previous = groups.at(-1);
    if (
      line.isExtra &&
      previous &&
      (line.segments[previous[0]].startTimeOffset ?? 0) === (segment.startTimeOffset ?? 0)
    )
      previous.push(index);
    else groups.push([index]);
  });
  return (
    <button
      ref={onLineRef}
      type="button"
      onClick={onClick}
      aria-current={isActive ? "true" : undefined}
      className={cn(
        "focus-visible:outline-ring hover:bg-accent/50 block min-h-9 w-full cursor-pointer rounded-sm py-1.5 text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 md:py-1",
        styles.line,
      )}
    >
      <span
        className={cn(
          "relative inline-block text-balance break-keep transition-colors duration-200",
          lyricContainerVariants({ variant: variantType, isActive }),
        )}
      >
        {groups.map((indices, groupIndex) => {
          const contents = indices.map((sIdx) => {
            const seg = line.segments[sIdx];
            let colorState: "default" | "extraTarget" | "extraUntarget" | "echo" | "cheer" =
              "default";
            if (line.isExtra) {
              const sameCue =
                activeSeg >= 0 &&
                (seg.startTimeOffset ?? 0) === (line.segments[activeSeg]?.startTimeOffset ?? 0);
              colorState = isActive && sameCue ? "extraTarget" : "extraUntarget";
            } else {
              if (seg.isEcho) colorState = "echo";
              else if (seg.isCheer) colorState = "cheer";
            }

            return (
              <span
                key={sIdx}
                data-lyric-segment={sIdx}
                className={cn(
                  line.isExtra && `seg-${index}-${sIdx}`,
                  lyricSegmentVariants({ variant: variantType, colorState }),
                )}
              >
                {seg.text}
              </span>
            );
          });
          const active =
            isActive &&
            activeSeg >= 0 &&
            indices.some(
              (index) =>
                (line.segments[index].startTimeOffset ?? 0) ===
                (line.segments[activeSeg].startTimeOffset ?? 0),
            );
          return line.isExtra ? (
            <span
              key={groupIndex}
              className={cn("inline-flex", active && "underline underline-offset-4")}
            >
              {contents}
            </span>
          ) : (
            <Fragment key={groupIndex}>{contents}</Fragment>
          );
        })}
      </span>
    </button>
  );
}
