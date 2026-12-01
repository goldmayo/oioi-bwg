import Link from "next/link";

import { ThemeToggle } from "@/shared/ui/theme-toggle";

export function MobileHeader() {
  return (
    <header className="bg-background sticky top-0 z-40 w-full border-b md:hidden">
      <div className="flex h-14 items-center justify-between px-4">
        <Link href="/" prefetch={false} className="group flex items-center gap-2">
          <div className="bg-qwer-rockation h-2.5 w-2.5 rounded-full" />
          <span className="text-foreground text-lg font-black tracking-tighter uppercase">
            <span>O</span>
            <span className="text-qwer-w">I</span>
            <span className="text-qwer-e">O</span>
            <span className="text-qwer-r">I</span>
            <span>BWG</span>
          </span>
        </Link>
        <ThemeToggle />
      </div>
    </header>
  );
}
