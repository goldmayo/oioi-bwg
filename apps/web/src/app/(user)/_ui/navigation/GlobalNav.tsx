"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/shared/lib/utils";

import { BrandLogo } from "./BrandLogo";
import { HeaderSearchLink } from "./HeaderSearchLink";
import { NavLinks } from "./NavLinks";

/** 곡 상세에서는 재생 화면과 같은 넓은 정렬선을 사용한다. */
export function GlobalNav() {
  const isSongDetail = usePathname().startsWith("/songs/");
  return (
    <header className="bg-card fixed inset-x-0 top-0 z-40 hidden border-b md:block">
      <div
        className={cn(
          "mx-auto flex h-[72px] max-w-[1168px] items-center gap-9 px-9",
          isSongDetail && "max-w-[1360px]",
        )}
      >
        {/* 로고 영역 (왼쪽) */}
        <Link
          href="/"
          className="focus-visible:outline-ring inline-flex min-h-11 shrink-0 items-center rounded-sm transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 active:opacity-75 motion-reduce:transition-none"
        >
          <BrandLogo />
        </Link>

        {/* 네비게이션 메뉴 (중앙) - 클라이언트 위임 */}
        <NavLinks />
        <div className="ml-auto flex items-center gap-3">
          <HeaderSearchLink />
        </div>
      </div>
    </header>
  );
}
