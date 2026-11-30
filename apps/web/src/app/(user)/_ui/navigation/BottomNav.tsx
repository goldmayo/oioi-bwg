"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { isNavigationActive, NAV_ITEMS } from "./nav-data";
export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav className="public-bottom-nav md:hidden" aria-label="모바일 전역 메뉴">
      {NAV_ITEMS.map((item) => {
        const active = isNavigationActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            prefetch={false}
            aria-current={active ? "page" : undefined}
          >
            <item.icon size={22} strokeWidth={active ? 2.5 : 2} />
            <span>{item.name}</span>
          </Link>
        );
      })}
    </nav>
  );
}
