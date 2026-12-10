"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { NAV_ITEMS } from "./nav-data";

export function BottomNav() {
  const pathname = usePathname();

  return (
    <nav
      className="bg-background/90 fixed inset-x-0 bottom-0 z-50 flex h-[var(--public-bottom-nav-height)] items-center justify-around border-t pb-[env(safe-area-inset-bottom,0px)] backdrop-blur-xl md:hidden"
      suppressHydrationWarning
    >
      {NAV_ITEMS.map((item) => {
        const isActive =
          pathname === item.href ||
          (item.href === "/chants" && pathname.startsWith("/songs/")) ||
          (item.href === "/more" && pathname.startsWith("/more/")) ||
          (item.href === "/" && (pathname === "/albums" || pathname.startsWith("/albums/")));
        return (
          <Link
            key={item.href}
            href={item.href}
            prefetch={false}
            aria-current={isActive ? "page" : undefined}
            className={`active:bg-pressed focus-visible:outline-ring flex h-full w-full flex-col items-center justify-center gap-1 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-4 motion-reduce:transition-none ${
              isActive ? "text-primary" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <div className="flex items-center justify-center rounded-full p-1">
              <item.icon size={22} strokeWidth={isActive ? 2.5 : 2} />
            </div>
            <span className={`text-[10px] font-bold ${isActive ? "opacity-100" : "opacity-70"}`}>
              {item.name}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
