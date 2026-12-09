import { ChevronLeft } from "lucide-react";
import Link from "next/link";

import { cn } from "@/shared/lib/utils";

interface MoreBackButtonProps {
  href?: string;
  label?: string;
  className?: string;
}

/**
 * [RENEWAL] 더보기 상부 경로 이동 버튼 (디자인 토큰 적용)
 */
export function MoreBackButton({
  href = "/more",
  label = "더보기",
  className,
}: MoreBackButtonProps) {
  return (
    <Link
      href={href}
      prefetch={false}
      className={cn(
        "group text-muted-foreground hover:text-foreground focus-visible:outline-ring inline-flex min-h-11 items-center gap-2 transition-[color,opacity] duration-150 active:opacity-75 focus-visible:outline-2 focus-visible:outline-offset-4 motion-reduce:transition-none",
        className,
      )}
    >
      <ChevronLeft
        size={18}
        className="transition-transform motion-safe:group-hover:-translate-x-1 motion-reduce:transition-none"
      />
      <span className="text-2xs leading-none font-bold tracking-widest uppercase">{label}</span>
    </Link>
  );
}

interface MoreHeaderProps {
  title: string;
  subTitle?: string;
  className?: string;
}

/**
 * [RENEWAL] 더보기 하위에 공통으로 사용되는 헤더 (반응형 텍스트 크기 최적화)
 */
export function MoreHeader({ title, className }: MoreHeaderProps) {
  return (
    <header className={cn("mb-7", className)}>
      <h1 className="text-foreground text-2xl font-bold tracking-tight md:text-3xl">{title}</h1>
    </header>
  );
}
