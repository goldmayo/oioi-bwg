import Link from "next/link";

import { ThemeToggle } from "@/shared/ui/theme-toggle";

import { NavLinks } from "./NavLinks";

export function MobileHeader() {
  return (
    <header className="bg-background sticky top-0 z-40 w-full border-b md:hidden">
      <div className="flex h-14 items-center justify-between px-4">
        <Link href="/" prefetch={false} className="group flex items-center gap-2">
          <span className="bg-primary size-2 rounded-full" aria-hidden="true" />
          <span className="text-foreground text-base font-bold tracking-tight">어이어이바위게</span>
        </Link>
        <ThemeToggle />
      </div>
      <div className="px-2 pb-1">
        <NavLinks />
      </div>
    </header>
  );
}
