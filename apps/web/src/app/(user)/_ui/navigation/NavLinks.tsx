"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { isNavigationActive, NAV_ITEMS } from "./nav-data";
export function NavLinks() {
  const pathname = usePathname();
  return (
    <nav className="public-desktop-links" aria-label="전역 메뉴">
      {NAV_ITEMS.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          prefetch={false}
          aria-current={isNavigationActive(pathname, item.href) ? "page" : undefined}
        >
          <item.icon size={18} />
          <span>{item.name}</span>
        </Link>
      ))}
    </nav>
  );
}
