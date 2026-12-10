"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { NAV_ITEMS } from "./nav-data";

/**
 * GNB의 상태(현재 활성화된 경로)만 담당하는 클라이언트 컴포넌트
 */
export function NavLinks() {
  const pathname = usePathname();

  return (
    <nav aria-label="주요 메뉴" className="flex items-center gap-2" suppressHydrationWarning>
      {NAV_ITEMS.map((item) => {
        const isActive =
          pathname === item.href ||
          (item.href === "/" && (pathname === "/albums" || pathname.startsWith("/albums/"))) ||
          (item.href === "/chants" && pathname.startsWith("/songs/")) ||
          (item.href === "/more" && pathname.startsWith("/more/"));
        return (
          <Link
            key={item.href}
            href={item.href}
            prefetch={false}
            aria-current={isActive ? "page" : undefined}
            className={`focus-visible:outline-ring hover:bg-accent active:bg-pressed flex min-h-11 items-center gap-1.5 rounded-md px-2 py-1 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 motion-reduce:transition-none ${
              isActive
                ? "text-foreground font-bold"
                : "text-muted-foreground hover:text-foreground font-medium"
            }`}
          >
            <span>{item.name}</span>
          </Link>
        );
      })}
    </nav>
  );
}
