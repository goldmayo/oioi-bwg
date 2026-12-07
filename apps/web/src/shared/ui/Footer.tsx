import Link from "next/link";

export function Footer() {
  return (
    <footer className="border-border border-t">
      <div className="mx-auto flex max-w-[1168px] flex-col items-center gap-3 px-5 py-7 text-center md:flex-row md:justify-between md:px-9 md:text-left">
        <div>
          <p className="text-sm font-semibold">OIOIBAWIGE</p>
          <p className="text-muted-foreground mt-2 text-xs">Fan-made Non-profit Project · ©2026</p>
        </div>
        <nav
          aria-label="서비스 안내"
          className="text-muted-foreground flex flex-wrap items-center justify-center gap-x-5 text-xs md:justify-end"
        >
          <Link
            href="/more/policy"
            className="inline-flex min-h-11 min-w-11 items-center justify-center hover:underline active:underline"
          >
            안내 및 약관
          </Link>
          <Link
            href="/more/report"
            className="inline-flex min-h-11 min-w-11 items-center justify-center hover:underline active:underline"
          >
            제보하기
          </Link>
          <Link
            href="/more/updates"
            className="inline-flex min-h-11 min-w-11 items-center justify-center hover:underline active:underline"
          >
            업데이트 내역
          </Link>
        </nav>
      </div>
    </footer>
  );
}
