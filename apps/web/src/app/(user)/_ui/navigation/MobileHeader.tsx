import Link from "next/link";

import { BrandLogo } from "./BrandLogo";
import { HeaderSearchLink } from "./HeaderSearchLink";

export function MobileHeader() {
  return (
    <header className="bg-card sticky top-0 z-40 w-full border-b md:hidden">
      <div className="flex h-14 items-center justify-between px-4">
        <Link
          href="/"
          prefetch={false}
          className="focus-visible:outline-ring inline-flex min-h-11 items-center rounded-sm transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 active:opacity-75 motion-reduce:transition-none"
        >
          <BrandLogo />
        </Link>
        <div className="flex items-center gap-1">
          <HeaderSearchLink mobile />
        </div>
      </div>
    </header>
  );
}
