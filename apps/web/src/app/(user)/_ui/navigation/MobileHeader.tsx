import { Search } from "lucide-react";
import Link from "next/link";

import { ThemeToggle } from "@/shared/ui/theme-toggle";

import { BrandLogo } from "./BrandLogo";

export function MobileHeader() {
  return (
    <header className="bg-card sticky top-0 z-40 w-full border-b md:hidden">
      <div className="flex h-14 items-center justify-between px-4">
        <Link href="/" prefetch={false}>
          <BrandLogo />
        </Link>
        <div className="flex items-center gap-1">
          <Link
            href="/chants#song-search"
            aria-label="곡·앨범 검색"
            className="inline-flex size-10 items-center justify-center rounded-md"
          >
            <Search className="size-5" />
          </Link>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
