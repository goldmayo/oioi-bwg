import { AlertCircle, ChevronRight, History, Megaphone, ShieldCheck } from "lucide-react";
import Link from "next/link";

import { constructMetadata } from "@/shared/lib/metadata";
import { cn } from "@/shared/lib/utils";

import { MoreHeader } from "./_ui/more-common";

const MENU_GROUPS = [
  {
    id: "service-news",
    name: "새 소식",
    items: [
      {
        name: "공지사항",
        href: "/more/notice",
        icon: Megaphone,
        color: "text-qwer-q",
        desc: "서비스 소식과 점검 안내",
      },
      {
        name: "업데이트 내역",
        href: "/more/updates",
        icon: History,
        color: "text-qwer-e",
        desc: "새로 생긴 기능과 바뀐 점",
      },
    ],
  },
  {
    id: "service-help",
    name: "이용 안내",
    items: [
      {
        name: "오류 제보",
        href: "/more/report",
        icon: AlertCircle,
        color: "text-qwer-w",
        desc: "잘못된 정보나 불편한 점을 알려주세요.",
      },
      {
        name: "안내 및 약관",
        href: "/more/policy",
        icon: ShieldCheck,
        color: "text-qwer-r",
        desc: "이용약관과 개인정보 처리방침",
      },
    ],
  },
];

export const metadata = constructMetadata({
  title: "서비스 안내",
  path: "/more",
  description: "어이어이바위게의 공지사항, 업데이트 내역과 이용 안내를 확인하세요.",
});

export default function MorePage() {
  return (
    <div className="mx-auto min-h-[75vh] w-full max-w-[1168px] px-5 py-6 md:px-9 md:py-9">
      <MoreHeader title="더보기" />
      <div className="grid gap-7 md:grid-cols-2 md:gap-6 lg:gap-8">
        {MENU_GROUPS.map((group) => (
          <section key={group.id} aria-labelledby={group.id}>
            <h2 id={group.id} className="text-muted-foreground mb-3 text-sm font-medium">
              {group.name}
            </h2>
            <ul className="bg-card divide-border/60 divide-y overflow-hidden rounded-xl">
              {group.items.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    prefetch={false}
                    className="group text-foreground hover:bg-accent active:bg-accent focus-visible:outline-ring flex min-h-24 items-center gap-4 px-5 py-5 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 motion-reduce:transition-none md:min-h-28 md:px-6"
                  >
                    <item.icon aria-hidden="true" className={cn("size-6 shrink-0", item.color)} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-base font-semibold md:text-lg">{item.name}</span>
                      <span className="text-muted-foreground mt-1 block text-sm leading-6 break-keep">
                        {item.desc}
                      </span>
                    </span>
                    <ChevronRight
                      aria-hidden="true"
                      className="text-muted-foreground size-5 shrink-0 transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none motion-reduce:transition-none"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
