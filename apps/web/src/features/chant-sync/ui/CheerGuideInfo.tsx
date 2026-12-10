import { useId } from "react";
import type { PublishedCheerGuide } from "@oioi-bwg/contracts/song";
import { BadgeCheck, ChevronDown, ExternalLink, Share2, Users } from "lucide-react";
import Link from "next/link";
import { Popover } from "radix-ui";

const modeCopy = {
  CONCERT: { label: "콘서트", description: "네임콜부터 떼창까지, 응원법을 함께 즐겨요." },
  FESTIVAL: { label: "페스티벌", description: "쉽게 따라 할 수 있는 네임콜과 떼창 위주로 즐겨요." },
};
const iconClass =
  "text-muted-foreground hover:text-primary hover:bg-accent active:bg-pressed data-[state=open]:bg-selected data-[state=open]:text-foreground data-[state=open]:hover:bg-selected data-[state=open]:active:bg-pressed focus-visible:outline-ring inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none";

export function CheerGuideInfo({
  guides,
  selected,
  onSelect,
  title,
  album,
  onShare,
  isSharing,
}: {
  guides: PublishedCheerGuide[];
  selected?: PublishedCheerGuide;
  onSelect: (id: string) => void;
  title: string;
  album?: { name: string; imageSlug: string };
  onShare: () => void;
  isSharing: boolean;
}) {
  const name = useId();
  const sourceLabel = selected?.sourceType === "OFFICIAL" ? "공식" : "팬덤";
  const links = [
    ...(selected?.guideVideoUrl
      ? [{ url: selected.guideVideoUrl, label: "응원법 영상 보기" }]
      : []),
    ...(selected?.sourceUrl && selected.sourceUrl !== selected.guideVideoUrl
      ? [{ url: selected.sourceUrl, label: "원본 보기" }]
      : []),
  ];
  return (
    <div className="px-4 py-2.5 md:px-5 md:py-4">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl leading-tight font-bold tracking-tight text-balance wrap-anywhere md:text-2xl lg:text-[28px]">
            {title}
          </h1>
          <div className="mt-1 flex min-h-5 flex-wrap items-center gap-x-3 text-[13px]">
            {guides.length > 1 ? (
              <fieldset className="flex min-w-0 flex-wrap gap-3">
                <legend className="sr-only">응원법 종류</legend>
                {guides.map((guide) => (
                  <label
                    key={guide.id}
                    className="group/mode cursor-pointer"
                    title={modeCopy[guide.mode].description}
                  >
                    <input
                      className="peer sr-only"
                      type="radio"
                      name={name}
                      value={guide.id}
                      checked={guide.id === selected?.id}
                      onChange={() => onSelect(guide.id)}
                    />
                    <span className="text-muted-foreground peer-checked:text-foreground peer-focus-visible:outline-ring inline-flex min-h-11 items-center underline-offset-4 transition-[color,opacity] duration-150 group-active/mode:opacity-75 peer-checked:underline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-active:opacity-75 motion-reduce:transition-none">
                      {modeCopy[guide.mode].label}
                    </span>
                  </label>
                ))}
              </fieldset>
            ) : selected ? (
              <span title={modeCopy[selected.mode].description}>
                {modeCopy[selected.mode].label}
              </span>
            ) : null}
            {selected && (
              <span
                className="text-muted-foreground inline-flex items-center gap-1 text-xs"
                title={
                  selected.sourceType === "OFFICIAL"
                    ? "공식 응원법이에요."
                    : "팬들 사이에서 자연스럽게 생겨난 응원법이에요."
                }
              >
                {selected.sourceType === "OFFICIAL" ? (
                  <BadgeCheck aria-hidden="true" className="text-guide-official-icon size-4" />
                ) : (
                  <Users aria-hidden="true" className="size-4" />
                )}
                {sourceLabel}
              </span>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center">
          <button
            type="button"
            className={iconClass}
            onClick={onShare}
            aria-label="공유하기"
            title="공유하기"
            disabled={isSharing}
          >
            <Share2 className="size-4" aria-hidden="true" />
          </button>
          <Popover.Root>
            <Popover.Trigger asChild>
              <button type="button" className={`${iconClass} group`} aria-label="곡과 응원법 정보">
                <ChevronDown
                  className="size-5 transition-transform duration-150 group-data-[state=open]:rotate-180 motion-reduce:transition-none"
                  aria-hidden="true"
                />
              </button>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                align="end"
                sideOffset={8}
                collisionPadding={16}
                aria-label="곡과 응원법 정보"
                className="bg-popover text-popover-foreground border-border data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 z-50 max-h-[min(24rem,var(--radix-popover-content-available-height))] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border p-4 text-[13px] leading-relaxed shadow-lg duration-150 motion-reduce:animate-none! motion-reduce:transition-none!"
              >
                {album && (
                  <Link
                    href={`/albums/${album.imageSlug}`}
                    className="text-muted-foreground focus-visible:outline-ring flex min-h-11 items-center transition-opacity duration-150 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 active:opacity-75 motion-reduce:transition-none"
                  >
                    QWER · {album.name}
                  </Link>
                )}
                {links.map(({ url, label }) => (
                  <a
                    key={url}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="focus-visible:outline-ring flex min-h-11 w-fit items-center gap-1.5 underline underline-offset-4 transition-opacity duration-150 hover:decoration-2 focus-visible:outline-2 focus-visible:outline-offset-2 active:opacity-75 motion-reduce:transition-none"
                  >
                    {label}
                    <ExternalLink className="size-3.5" />
                  </a>
                ))}
                {selected?.description && (
                  <p className="text-muted-foreground pt-2 break-words whitespace-pre-wrap">
                    {selected.description}
                  </p>
                )}
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        </div>
      </div>
    </div>
  );
}
