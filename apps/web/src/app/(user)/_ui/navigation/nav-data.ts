import { House, Mic2, MoreHorizontal } from "lucide-react";

export const NAV_ITEMS = [
  {
    name: "홈",
    href: "/",
    icon: House,
  },
  {
    name: "응원법",
    href: "/chants",
    icon: Mic2,
  },
  {
    name: "더보기",
    href: "/more",
    icon: MoreHorizontal,
  },
];

export function isNavigationActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/" || pathname.startsWith("/albums/");
  if (href === "/chants" && pathname.startsWith("/songs/")) return true;
  return pathname === href || pathname.startsWith(href + "/");
}
