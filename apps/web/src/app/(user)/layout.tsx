import { ReactNode } from "react";

import { Footer } from "@/shared/ui/Footer";

import { BottomNav } from "./_ui/navigation/BottomNav";
import { GlobalNav } from "./_ui/navigation/GlobalNav";
import { MobileHeader } from "./_ui/navigation/MobileHeader";
import { ScrollActivity } from "./_ui/scroll-activity";

import "./public-web.css";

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
    <div className="public-web bg-background flex min-h-dvh flex-col pb-[68px] md:pt-[72px] md:pb-0">
      {/* 데스크톱 전역 헤더 */}
      <GlobalNav />
      <div className="flex w-full flex-1 flex-col">
        {/* 모바일 전용 상단 로고 헤더 */}
        <MobileHeader />
        <main className="flex-1">
          {children}
          {modal}
        </main>
        <Footer />
      </div>

      {/* 모바일 전용 하단 탭 네비게이션 */}
      <BottomNav />
      <ScrollActivity />
    </div>
  );
}
