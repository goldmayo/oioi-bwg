import { ReactNode } from "react";

import { Footer } from "@/shared/ui/Footer";

import { BottomNav } from "./_ui/navigation/BottomNav";
import { GlobalNav } from "./_ui/navigation/GlobalNav";
import { MobileHeader } from "./_ui/navigation/MobileHeader";

/**
 * 사용자 페이지 공통 레이아웃.
 */
export default function UserLayout({
  children,
  modal,
}: {
  children: ReactNode;
  modal?: ReactNode;
}) {
  return (
    <div className="bg-background flex min-h-dvh">
      <a
        href="#main-content"
        className="focus:bg-foreground focus:text-background sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-5 focus:z-[60] focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-lg focus:px-4 focus:py-2 focus:shadow-md"
      >
        본문으로 건너뛰기
      </a>
      {/* PC 전용 좌측 사이드바 (LNB) */}
      <GlobalNav />
      <div className="flex w-full min-w-0 flex-col pb-[var(--public-bottom-nav-height)] md:pt-[72px] md:pb-0">
        {/* 모바일 전용 상단 로고 헤더 */}
        <MobileHeader />
        <main id="main-content" tabIndex={-1} className="flex-1 scroll-mt-20 focus:outline-none">
          {children}
          {modal}
        </main>
        <Footer />
        <BottomNav />
      </div>
    </div>
  );
}
