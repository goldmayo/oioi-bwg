"use client";

import { Fragment, useCallback, useRef, useState } from "react";
import { useGSAP } from "@gsap/react";
import type { LyricLine, PublishedCheerGuide } from "@oioi-bwg/contracts/song";
import { cva } from "class-variance-authority";
import gsap from "gsap";
import { ScrollToPlugin } from "gsap/ScrollToPlugin";
import { toast } from "sonner";

import type { Album } from "@/entities/album";

import { analytics } from "@/shared/lib/analytics";
import { cn } from "@/shared/lib/utils";
import { useAdWatcher } from "@/shared/model/useAdWatcher";
import type { YouTubePlayerInstance } from "@/shared/model/youtube";
import { Button } from "@/shared/ui/button";
import { YouTubePlayer } from "@/shared/ui/YouTubePlayer";

import { getLyricsPosition } from "../lib/lyrics-position";
import { usePracticePlayback } from "../model/use-practice-playback";
import { usePublishedGuide } from "../model/use-published-guide";

import { CheerGuideInfo } from "./CheerGuideInfo";
import { PracticeControls } from "./PracticeControls";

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
  const [following, setFollowing] = useState(true);
  const touchStartY = useRef<number | null>(null);

  const pauseFollowing = () => {
    setFollowing(false);
    if (scrollContainerRef.current) gsap.killTweensOf(scrollContainerRef.current);
  };
  const resumeFollowing = () => {
    if (player && !isAdPlaying) updatePosition(lyrics, player.getCurrentTime());
    setFollowing(true);
  };

  // 광고 감시 훅 연동
  const isAdPlaying = useAdWatcher(player, song.youtubeId);
  const playback = usePracticePlayback(player, isAdPlaying);
  const onPracticeReady = playback.onReady;
  const handlePlayerReady = useCallback(
    (next: YouTubePlayerInstance | null) => {
      setPlayer(next);
      onPracticeReady(next);
    },
    [onPracticeReady],
  );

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
    setFollowing(true);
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
    playback.onTimeUpdate();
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
    if (!following || currentIndex < 0) return;
    const target = lineRefs.current[currentIndex];
    const container = scrollContainerRef.current;

    if (!target || !container) return;

    const bounds = container.getBoundingClientRect();
    const bottomSpace = parseFloat(getComputedStyle(container).scrollPaddingBottom) || 0;
    const visibleTop = Math.max(bounds.top, 0);
    const visibleBottom = Math.min(bounds.bottom, window.innerHeight - bottomSpace);
    const topOffset = Math.max(
      0,
      visibleTop - bounds.top + (visibleBottom - visibleTop - target.offsetHeight) / 2,
    );

    // 이전 이동을 현재 위치에서 끝내고 새 줄로 이어 간다. revert는 위치를 되돌린다.
    gsap.killTweensOf(container);
    gsap.to(container, {
      overwrite: "auto",
      scrollTo: {
        y: target,
        offsetY: topOffset,
        // 추적 중 브라우저의 위치 보정을 수동 탐색으로 오인하지 않는다.
        // wheel·touch·key·focus 입력은 아래 핸들러가 직접 추적을 중단한다.
        autoKill: false,
      },
      duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 0.45,
      ease: "power2.out",
    });
  }, [currentIndex, lyrics, following]);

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
        "dark bg-background text-foreground flex flex-col overflow-hidden lg:flex-row",
        styles.viewer,
      )}
    >
      <SongMedia
        song={song}
        album={album}
        playback={playback}
        handleTimeUpdate={handleTimeUpdate}
        handlePlayerReady={handlePlayerReady}
        selectedGuide={selectedGuide}
        handleGuideChange={handleGuideChange}
        handleShare={handleShare}
        isSharing={isSharing}
      />

      {/* 가사 스크롤 영역 */}
      <div className="relative min-h-0 min-w-0 flex-1">
        <div
          ref={scrollContainerRef}
          role="region"
          aria-label="응원법 가사"
          data-following={following}
          tabIndex={0}
          onWheel={(event) => {
            if (event.deltaY !== 0) pauseFollowing();
          }}
          onTouchStart={(event) => {
            touchStartY.current = event.touches[0]?.clientY ?? null;
          }}
          onTouchMove={(event) => {
            const y = event.touches[0]?.clientY;
            if (
              touchStartY.current !== null &&
              y !== undefined &&
              Math.abs(y - touchStartY.current) > 8
            )
              pauseFollowing();
          }}
          onTouchEnd={() => {
            touchStartY.current = null;
          }}
          onTouchCancel={() => {
            touchStartY.current = null;
          }}
          onPointerDown={(event) => {
            if (event.pointerType === "mouse" && event.target === event.currentTarget)
              pauseFollowing();
          }}
          onKeyDown={(event) => {
            if (
              ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)
            )
              pauseFollowing();
          }}
          onFocusCapture={(event) => {
            if (event.target !== event.currentTarget) pauseFollowing();
          }}
          className={cn(
            "focus-visible:outline-ring h-full overflow-x-hidden overflow-y-auto px-5 focus-visible:outline-2 focus-visible:outline-offset-[-2px] md:px-6",
            styles.lyrics,
          )}
        >
          <div className="mx-auto max-w-3xl pt-4 lg:pt-12">
            {/* 가사 목록 */}
            <div className="space-y-0.5 text-left text-xl leading-relaxed md:text-2xl lg:space-y-2 lg:text-center lg:text-[26px] xl:text-3xl">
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
        {!following && lyrics.length > 0 && (
          <Button
            type="button"
            variant="secondary"
            onClick={resumeFollowing}
            className="border-border active:bg-accent absolute right-6 bottom-4 z-10 min-h-11 border shadow-md"
          >
            현재 가사로
          </Button>
        )}
      </div>
    </div>
  );
}

function SongMedia({
  song,
  album,
  playback,
  handleTimeUpdate,
  handlePlayerReady,
  selectedGuide,
  handleGuideChange,
  handleShare,
  isSharing,
}: {
  song: LyricsViewerClientProps["song"];
  album?: Album;
  playback: ReturnType<typeof usePracticePlayback>;
  handleTimeUpdate: (time: number) => void;
  handlePlayerReady: (player: YouTubePlayerInstance | null) => void;
  selectedGuide: PublishedCheerGuide | null;
  handleGuideChange: (id: string) => void;
  handleShare: () => Promise<void>;
  isSharing: boolean;
}) {
  return (
    <section
      aria-label="영상과 곡 정보"
      className={cn(
        "border-border w-full shrink-0 border-b lg:h-full lg:w-[48%] lg:overflow-y-auto lg:border-b-0",
        styles.media,
      )}
    >
      <div className={styles.mediaContent}>
        <YouTubePlayer
          key={song.youtubeId}
          videoId={song.youtubeId}
          onTimeUpdate={handleTimeUpdate}
          onPlayerReady={handlePlayerReady}
          onPlaybackRateChange={playback.onRateChange}
          onStateChange={playback.onStateChange}
          className="border-0"
        />
        <CheerGuideInfo
          title={song.title}
          album={album}
          guides={song.cheerGuides ?? []}
          selected={selectedGuide ?? undefined}
          onSelect={handleGuideChange}
          onShare={handleShare}
          isSharing={isSharing}
        />
        <PracticeControls playback={playback} />
      </div>
    </section>
  );
}

// ----------------------------------------------------------------------
// 로컬 컴포넌트 & CVA (Class Variance Authority) 스타일 정의
// ----------------------------------------------------------------------

const lyricContainerVariants = cva("transition-colors motion-reduce:transition-none", {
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

const lyricSegmentVariants = cva("transition-colors motion-reduce:transition-none", {
  variants: {
    variant: {
      extra: "inline-block duration-100",
      normal: "wrap-break-word whitespace-pre-wrap",
    },
    colorState: {
      default: "",
      extraTarget: "underline decoration-2 underline-offset-4",
      extraUntarget: "",
      echo: "text-qwer-r underline decoration-current decoration-1 underline-offset-4",
      cheer: "text-qwer-w underline decoration-current decoration-1 underline-offset-4",
    },
    isActive: {
      true: "",
      false: "",
    },
  },
  compoundVariants: [
    {
      colorState: ["echo", "cheer"],
      isActive: true,
      className: "font-extrabold decoration-2",
    },
  ],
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
        "block min-h-9 w-full cursor-pointer rounded-sm py-1.5 text-left lg:py-1 lg:text-center",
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
                  lyricSegmentVariants({ variant: variantType, colorState, isActive }),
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
