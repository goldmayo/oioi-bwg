import { AlertCircle, ChevronRight, History, Megaphone, ShieldCheck } from "lucide-react";
import Link from "next/link";

import { constructMetadata } from "@/shared/lib/metadata";
import { cn } from "@/shared/lib/utils";

import { MoreHeader } from "./_ui/more-common";

// ----------------------------------------------------------------------
// 1. 메뉴 섹션 정의 (기획서 하위 경로 반영 + 디자인 토큰 적용)
// ----------------------------------------------------------------------
const MAIN_MENU = [
  {
    title: "Notice",
    items: [
      {
        name: "공지사항",
        href: "/more/notice",
        icon: Megaphone,
        color: "text-muted-foreground",
        desc: "중요 소식 및 서비스 점검 안내",
      },
    ],
  },
  {
    title: "Report",
    items: [
      {
        name: "오류 제보",
        href: "/more/report",
        icon: AlertCircle,
        color: "text-muted-foreground",
        desc: "불편한 점이나 버그 신고",
      },
    ],
  },
  {
    title: "Service Info",
    items: [
      {
        name: "업데이트 내역",
        href: "/more/updates",
        icon: History,
        color: "text-muted-foreground",
        desc: "최신 기능 및 개선 사항 확인",
      },
    ],
  },
  {
    title: "Policy",
    items: [
      {
        name: "안내 및 약관",
        href: "/more/policy",
        icon: ShieldCheck,
        color: "text-muted-foreground",
        desc: "서비스 이용 규정 및 개인정보 정책",
      },
    ],
  },
];

// ----------------------------------------------------------------------
// 2. 서버 컴포넌트 구현
// ----------------------------------------------------------------------
export const metadata = constructMetadata({
  title: "서비스 안내",
  path: "/more",
  description: "어이어이바위게의 공지사항, 업데이트 내역과 이용 안내를 확인하세요.",
});

export default function MorePage() {
  return (
    <div className="mx-auto min-h-[75vh] w-full max-w-[1168px] px-5 py-6 md:px-9 md:py-9">
      <MoreHeader title="더보기" subTitle="more" />

      {/* 메뉴 섹션 리스트 */}
      <div className="flex max-w-3xl flex-col divide-y">
        {MAIN_MENU.map((section) => (
          <section key={section.title} className="flex flex-col">
            <div className="grid grid-cols-1 gap-3">
              {section.items.map((item) => (
                <Link
                  key={item.name}
                  href={item.href}
                  prefetch={false}
                  className="group hover:bg-accent flex w-full items-center justify-between rounded-lg py-5 transition-colors"
                >
                  <div className="flex items-center gap-4">
                    <div
                      className={cn(
                        "text-muted-foreground flex size-10 items-center justify-center",
                        item.color,
                      )}
                    >
                      <item.icon size={24} />
                    </div>
                    <div className="flex flex-col">
                      <span className="text-foreground group-hover:text-primary text-base font-bold transition-colors">
                        {item.name}
                      </span>
                      <span className="text-muted-foreground text-xs font-medium tracking-tight">
                        {item.desc}
                      </span>
                    </div>
                  </div>
                  <div className="text-muted-foreground/20 group-hover:text-foreground transition-all group-hover:translate-x-1">
                    <ChevronRight size={20} />
                  </div>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
