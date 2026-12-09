"use client";

import { Search } from "lucide-react";
import Link from "next/link";

import { cn } from "@/shared/lib/utils";

export function HeaderSearchLink({ mobile = false }: { mobile?: boolean }) {
  return (
    <Link
      href="/chants#song-search"
      aria-label="곡·앨범 검색"
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)
          return;
        const input = document.getElementById("song-search");
        if (input instanceof HTMLInputElement) {
          event.preventDefault();
          input.focus();
        }
      }}
      className={cn(
        "text-muted-foreground hover:text-foreground active:bg-pressed active:text-foreground focus-visible:outline-ring inline-flex h-11 shrink-0 items-center rounded-lg transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2",
        mobile
          ? "hover:bg-accent w-11 justify-center"
          : "bg-secondary hover:bg-accent w-48 gap-2.5 px-3.5 text-sm lg:w-64 xl:w-72",
      )}
    >
      <Search className={mobile ? "size-5" : "size-4"} aria-hidden="true" />
      {!mobile && <span>곡·앨범 검색</span>}
    </Link>
  );
}
