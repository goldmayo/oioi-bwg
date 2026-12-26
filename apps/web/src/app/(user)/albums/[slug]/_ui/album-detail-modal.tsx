"use client";

import { useRef, useState } from "react";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { type Album, AlbumCover } from "@/entities/album";
import { SongTitleBadge } from "@/entities/song";

import { analytics } from "@/shared/lib/analytics";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/shared/ui/dialog";

interface AlbumDetailModalProps {
  album: Album;
  onClose?: () => void;
}

export function AlbumDetailModal({ album, onClose }: AlbumDetailModalProps) {
  const router = useRouter();
  const [open, setOpen] = useState(true);
  const [modalElement, setModalElement] = useState<HTMLDivElement | null>(null);
  const [backdropElement, setBackdropElement] = useState<HTMLDivElement | null>(null);
  const closing = useRef(false);
  const returnFocus = useRef<HTMLElement | null>(null);
  /**
   * 모달 진입 애니메이션
   */
  const { contextSafe } = useGSAP(
    () => {
      if (modalElement && backdropElement) {
        gsap.fromTo(backdropElement, { opacity: 0 }, { opacity: 1, duration: 0.3, ease: "none" });

        gsap.fromTo(
          modalElement,
          { scale: 0.99 },
          { scale: 1, duration: 0.5, ease: "back.out(1.2)" },
        );
      }
    },
    { dependencies: [modalElement, backdropElement], revertOnUpdate: true },
  );

  /**
   * 닫기 애니메이션 수행 후 부모의 onClose 호출 혹은 홈으로 이동
   */
  const handleClose = () => {
    if (closing.current || !modalElement || !backdropElement) return;
    closing.current = true;
    contextSafe(() => {
      gsap.killTweensOf([modalElement, backdropElement]);

      // 강제 라우팅(replace) 대신 부드러운 푸시(push)를 사용하여 Next.js <Link>와 똑같이 캐시를 활용하도록 합니다
      const tl = gsap.timeline({
        onComplete: () => {
          setOpen(false);
          if (onClose) {
            onClose();
          } else {
            router.push("/", { scroll: false });
          }
        },
      });

      tl.to(modalElement, {
        scale: 0.99,
        opacity: 0,
        duration: 0.4,
        ease: "power2.out",
      }).to(
        backdropElement,
        {
          opacity: 0,
          duration: 0.4,
          ease: "power2.out",
        },
        "<",
      );
    })();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) handleClose();
      }}
    >
      <DialogContent
        portalled={false}
        className="h-[85vh] max-h-[85vh] w-[calc(100%-2rem)] max-w-5xl gap-0 border-0 bg-transparent p-0 shadow-none data-[state=closed]:animate-none data-[state=open]:animate-none sm:max-w-5xl md:w-[calc(100%-5rem)]"
        showCloseButton={false}
        overlayProps={{
          ref: setBackdropElement,
          className:
            "bg-background/80 backdrop-blur-xl data-[state=open]:animate-none data-[state=closed]:animate-none",
        }}
        onOpenAutoFocus={() => {
          returnFocus.current =
            document.activeElement instanceof HTMLElement ? document.activeElement : null;
        }}
        onCloseAutoFocus={(event) => {
          if (returnFocus.current?.isConnected) {
            event.preventDefault();
            returnFocus.current.focus();
          }
        }}
      >
        <DialogTitle className="sr-only">{album.name}</DialogTitle>
        <DialogDescription className="sr-only">수록곡 목록</DialogDescription>
        <div
          ref={setModalElement}
          className="bg-card border-border pointer-events-auto relative flex h-full w-full flex-col overflow-hidden rounded-2xl border shadow-2xl md:flex-row"
        >
          {/* 정사각형 표지가 object-cover로 채워야 하는 가로와 세로 중 긴 쪽에 맞춘다. */}
          <div className="border-border/50 relative h-[35vh] w-full shrink-0 overflow-hidden border-b md:h-full md:w-[45%] md:border-r md:border-b-0">
            <AlbumCover
              src={album.imgUrl}
              alt={album.name}
              sizes="(min-width: 48rem) max(85vh, min(28.8rem, 45vw - 2.25rem)), max(35vh, 100vw - 2rem)"
              loading="eager"
            />
            <div className="absolute inset-0 bg-linear-to-t from-black/80 via-black/20 to-transparent md:bg-linear-to-r md:from-transparent md:to-black/20" />

            <div className="border-border/10 absolute right-8 bottom-8 left-8 z-10 mb-4 border-b pb-4 text-left md:hidden">
              <Badge
                style={{ backgroundColor: album.color }}
                className="mb-3 rounded-full border-none px-3 py-0.5 font-black text-white"
              >
                {album.name.split(":")[0]}
              </Badge>
              <h2 className="text-3xl leading-tight font-black tracking-tighter text-white">
                {album.name.includes(":") ? album.name.split(":")[1].trim() : album.name}
              </h2>
            </div>

            <Button
              variant="ghost"
              size="icon"
              className="absolute top-8 left-8 z-20 h-12 w-12 rounded-full border border-white/10 bg-black/20 text-white backdrop-blur-xl hover:bg-black/40"
              onClick={handleClose}
              aria-label="앨범 상세 닫기"
            >
              <X size={24} />
            </Button>
          </div>

          {/* 우측: 수록곡 리스트 */}
          <div className="flex flex-1 flex-col overflow-hidden">
            <header className="bg-card/90 sticky top-0 z-10 hidden px-16 pt-16 pb-8 text-left backdrop-blur-md md:block">
              <Badge
                style={{ backgroundColor: album.color }}
                className="mb-6 rounded-full border-none px-4 py-1 font-black text-white shadow-sm"
              >
                {album.name.split(":")[0]}
              </Badge>
              <h2 className="text-foreground mb-4 text-4xl leading-tight font-black tracking-tighter lg:text-6xl">
                {album.name.includes(":") ? album.name.split(":")[1].trim() : album.name}
              </h2>
              <div className="h-1.5 w-24 rounded-full" style={{ backgroundColor: album.color }} />
            </header>

            <div className="flex-1 overflow-y-auto px-8 pt-8 pb-16 md:px-16 md:pt-0">
              <div className="mx-auto grid max-w-xl gap-3 md:mx-0">
                {album.songs.map((song, idx) => (
                  <Link
                    key={song.title}
                    href={`/songs/${song.slug}`}
                    prefetch={false}
                    onClick={() => analytics.trackSongClick(song.title, album.name)}
                    className="song-item border-border/30 bg-background/50 hover:bg-accent flex items-center justify-between rounded-2xl border p-5 transition-all duration-300"
                  >
                    <div className="flex items-center gap-6">
                      <span className="text-muted-foreground font-mono text-sm font-bold opacity-40">
                        {(idx + 1).toString().padStart(2, "0")}
                      </span>
                      <h4 className="group-hover:text-qwer-w text-left text-xl font-bold tracking-tight transition-colors">
                        {song.title}
                      </h4>
                    </div>
                    <div className="flex items-center gap-2">
                      {song.isTitle && <SongTitleBadge theme="rock" size="md" />}
                      {/* {song.hasOfficial && <OfficialBadge type="w" size="md" />} */}
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
