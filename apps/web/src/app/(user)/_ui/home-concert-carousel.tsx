"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { PublicHomeCarousel } from "@oioi-bwg/contracts/home-carousel";
import Autoplay from "embla-carousel-autoplay";
import { Pause, Play } from "lucide-react";
import Image from "next/image";

import { Carousel, type CarouselApi, CarouselContent, CarouselItem } from "@/shared/ui/carousel";
export function HomeConcertCarousel({ items }: { items: PublicHomeCarousel["items"] }) {
  const [api, setApi] = useState<CarouselApi>();
  const [selected, setSelected] = useState(0);
  const [paused, setPaused] = useState(false);
  const root = useRef<HTMLElement>(null);
  const autoplay = useMemo(
    () =>
      Autoplay({
        delay: 3000,
        playOnInit: false,
        stopOnInteraction: true,
        stopOnMouseEnter: false,
        stopOnFocusIn: false,
      }),
    [],
  );
  useEffect(() => {
    const element = root.current;
    if (!api || !element) return;
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    let active = true;
    let visible = true;
    let hovering = false;
    const hasReadingFocus = () =>
      element.contains(document.activeElement) &&
      !document.activeElement?.closest("[data-autoplay-toggle]");
    const select = () => setSelected(api.selectedScrollSnap());
    const update = () => {
      if (!active) return;
      if (
        document.hidden ||
        !visible ||
        media.matches ||
        paused ||
        hovering ||
        hasReadingFocus() ||
        items.length < 2
      )
        autoplay.stop();
      else autoplay.play();
    };
    const enter = (event: PointerEvent) => {
      hovering = event.pointerType === "mouse";
      update();
    };
    const leave = () => {
      hovering = false;
      update();
    };
    // focusout 직후에는 activeElement가 이전 요소여서 다음 microtask에서 확인한다.
    const focusOut = () => queueMicrotask(update);
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    });
    observer.observe(element);
    api.on("select", select);
    api.on("pointerUp", update);
    element.addEventListener("pointerenter", enter);
    element.addEventListener("pointerleave", leave);
    element.addEventListener("focusin", update);
    element.addEventListener("focusout", focusOut);
    document.addEventListener("visibilitychange", update);
    media.addEventListener("change", update);
    update();
    return () => {
      active = false;
      observer.disconnect();
      api.off("select", select);
      api.off("pointerUp", update);
      element.removeEventListener("pointerenter", enter);
      element.removeEventListener("pointerleave", leave);
      element.removeEventListener("focusin", update);
      element.removeEventListener("focusout", focusOut);
      document.removeEventListener("visibilitychange", update);
      media.removeEventListener("change", update);
      autoplay.stop();
    };
  }, [api, autoplay, items.length, paused]);
  return (
    <section ref={root} className="home-hero" aria-label="QWER 공연 사진">
      <div className="h-full">
        <Carousel
          setApi={setApi}
          opts={{ loop: true }}
          plugins={[autoplay]}
          className="home-carousel"
        >
          <CarouselContent className="ml-0">
            {items.map((item, index) => {
              const picture = (
                <Image
                  src={item.image.url}
                  alt={item.alt}
                  fill
                  sizes="100vw"
                  priority={index === 0}
                  className="object-cover"
                />
              );
              return (
                <CarouselItem
                  key={item.id}
                  className="relative h-full pl-0"
                  aria-label={String(index + 1) + " / " + items.length}
                >
                  {item.href ? (
                    <a href={item.href} className="block h-full">
                      {picture}
                    </a>
                  ) : (
                    picture
                  )}
                </CarouselItem>
              );
            })}
          </CarouselContent>
        </Carousel>
      </div>
      <h1 className="home-slogan">
        응원은 자유롭게
        <br />
        같이 하면 더 즐겁게
      </h1>
      {items.length > 1 && (
        <div className="home-carousel-controls">
          <div className="flex" role="group" aria-label="공연 사진 선택">
            {items.map((item, index) => (
              <button
                key={item.id}
                type="button"
                className="home-carousel-dot"
                data-ripple
                aria-label={"사진 " + (index + 1) + " · " + item.alt}
                aria-pressed={selected === index}
                onClick={() => {
                  api?.scrollTo(index);
                  autoplay.reset();
                }}
              >
                <span />
              </button>
            ))}
          </div>
          <button
            type="button"
            className="home-carousel-pause"
            data-ripple
            data-autoplay-toggle
            aria-label={paused ? "사진 자동 넘김 재개" : "사진 자동 넘김 일시정지"}
            onClick={() => setPaused((value) => !value)}
          >
            {paused ? <Play size={16} /> : <Pause size={16} />}
          </button>
        </div>
      )}
    </section>
  );
}
