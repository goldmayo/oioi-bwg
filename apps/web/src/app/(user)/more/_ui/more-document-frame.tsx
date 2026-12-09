import type { ReactNode } from "react";
import Link from "next/link";

export function MoreDocumentFrame({
  title,
  href,
  children,
}: {
  title: string;
  href: string;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto min-h-[75vh] w-full max-w-[1168px] px-5 pt-6 pb-14 md:px-9 md:pt-9 md:pb-20">
      <nav
        aria-label="현재 위치"
        className="text-muted-foreground mb-7 flex flex-wrap items-center gap-3 text-sm"
      >
        <Link
          href="/more"
          prefetch={false}
          className="hover:text-foreground focus-visible:outline-ring -mx-1 -my-3 inline-flex min-h-11 items-center rounded-sm px-1 transition-[color,opacity] duration-150 focus-visible:outline-2 focus-visible:outline-offset-4 active:opacity-75 motion-reduce:transition-none"
        >
          더보기
        </Link>
        <span aria-hidden="true">/</span>
        <Link
          href={href}
          prefetch={false}
          className="hover:text-foreground focus-visible:outline-ring -mx-1 -my-3 inline-flex min-h-11 items-center rounded-sm px-1 transition-[color,opacity] duration-150 focus-visible:outline-2 focus-visible:outline-offset-4 active:opacity-75 motion-reduce:transition-none"
        >
          {title}
        </Link>
      </nav>
      <div className="border-border mb-7 border-b pb-6">
        <h1 className="text-foreground text-2xl leading-tight font-bold tracking-tight text-balance md:text-3xl">
          {title}
        </h1>
      </div>
      {children}
    </div>
  );
}
