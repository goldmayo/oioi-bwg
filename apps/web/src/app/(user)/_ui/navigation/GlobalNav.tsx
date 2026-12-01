import { Search } from "lucide-react";
import Link from "next/link";

import { ThemeToggle } from "@/shared/ui/theme-toggle";

import { BrandLogo } from "./BrandLogo";
import { NavLinks } from "./NavLinks";

/**
 * 전역 상단 네비게이션 (서버 컴포넌트)
 * 페이지 렌더링 최적화를 위해 CSS와 레이아웃은 서버에서 그리고,
 * 라우팅 상태(활성화 색상)만 NavLinks 클라이언트 컴포넌트가 담당합니다.
 */
export function GlobalNav() {
  return (
    <header className="bg-card fixed inset-x-0 top-0 z-40 hidden border-b md:block">
      <div className="mx-auto flex h-[72px] max-w-[1168px] items-center gap-9 px-9">
        {/* 로고 영역 (왼쪽) */}
        <Link href="/" className="shrink-0">
          <BrandLogo />
        </Link>

        {/* 네비게이션 메뉴 (중앙) - 클라이언트 위임 */}
        <NavLinks />
        <div className="ml-auto flex items-center gap-3">
          <Link
            href="/chants#song-search"
            className="bg-secondary text-muted-foreground flex h-10 items-center gap-2 rounded-lg px-3 text-sm"
          >
            <Search className="size-4" aria-hidden="true" /> 곡·앨범 검색
          </Link>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
