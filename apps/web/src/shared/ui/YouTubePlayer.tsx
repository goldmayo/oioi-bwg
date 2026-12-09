"use client";

import { useEffect, useRef, useState } from "react";

import { cn } from "@/shared/lib/utils";
import type { YouTubeEvent, YouTubePlayerInstance } from "@/shared/model/youtube";

interface YouTubePlayerProps {
  videoId: string;
  className?: string;
  posterUrl?: string;
  onTimeUpdate: (time: number) => void;
  onStateChange?: (state: number) => void;
  onPlaybackRateChange?: (rate: number) => void;
  onPlayerReady?: (player: YouTubePlayerInstance | null) => void;
}

declare global {
  interface Window {
    // oxlint-disable-next-line typescript/no-explicit-any
    YT: any;
    onYouTubeIframeAPIReady: () => void;
  }
}

export function YouTubePlayer(props: YouTubePlayerProps) {
  const { videoId, className } = props;
  const playerRef = useRef<YouTubePlayerInstance | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const callbacks = useRef(props);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    callbacks.current = props;
  });

  useEffect(() => {
    let disposed = false;
    let playing = false;
    let frame = 0;
    const updateTime = () => {
      if (!playing || disposed) return;
      if (playerRef.current) callbacks.current.onTimeUpdate(playerRef.current.getCurrentTime());
      frame = requestAnimationFrame(updateTime);
    };
    const init = () => {
      if (disposed || !containerRef.current || !window.YT?.Player) return;
      playerRef.current = new window.YT.Player(containerRef.current, {
        width: "100%",
        height: "100%",
        videoId,
        playerVars: {
          autoplay: 0,
          controls: 1,
          playsinline: 1,
          rel: 0,
          origin: window.location.origin,
        },
        events: {
          onReady: (event: YouTubeEvent) => {
            if (disposed) return;
            callbacks.current.onPlayerReady?.(event.target);
            callbacks.current.onTimeUpdate(event.target.getCurrentTime());
          },
          onError: () => {
            if (!disposed) {
              setFailed(true);
              callbacks.current.onPlayerReady?.(null);
            }
          },
          onPlaybackRateChange: (event: YouTubeEvent) =>
            callbacks.current.onPlaybackRateChange?.(event.data),
          onStateChange: (event: YouTubeEvent) => {
            callbacks.current.onStateChange?.(event.data);
            cancelAnimationFrame(frame);
            playing = event.data === 1;
            if (playing) frame = requestAnimationFrame(updateTime);
            else if (!disposed) callbacks.current.onTimeUpdate(event.target.getCurrentTime());
          },
        },
      });
    };
    const previousReady = window.onYouTubeIframeAPIReady;
    const ready = () => {
      previousReady?.();
      init();
    };
    if (window.YT?.Player) init();
    else {
      window.onYouTubeIframeAPIReady = ready;
      if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
        const script = document.createElement("script");
        script.src = "https://www.youtube.com/iframe_api";
        script.onerror = () => {
          if (!disposed) setFailed(true);
        };
        document.head.append(script);
      }
    }
    return () => {
      disposed = true;
      playing = false;
      cancelAnimationFrame(frame);
      playerRef.current?.destroy();
      playerRef.current = null;
      if (window.onYouTubeIframeAPIReady === ready) window.onYouTubeIframeAPIReady = previousReady;
    };
  }, [videoId]);

  return (
    <>
      <div
        className={cn(
          "relative aspect-video min-h-[200px] w-full bg-black [&_iframe]:absolute [&_iframe]:inset-0 [&_iframe]:h-full [&_iframe]:w-full",
          className,
        )}
      >
        <div ref={containerRef} className="absolute inset-0 h-full w-full" />
      </div>
      {failed && (
        <a
          href={`https://www.youtube.com/watch?v=${videoId}`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary block px-4 py-3 text-sm underline underline-offset-4"
        >
          영상을 불러오지 못했어요. YouTube에서 보기
        </a>
      )}
    </>
  );
}
