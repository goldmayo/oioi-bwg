import Link from "next/link";

export function Footer() {
  return (
    <footer className="border-border border-t">
      <div className="mx-auto flex max-w-[1168px] flex-col justify-between gap-5 px-5 py-7 md:flex-row md:items-center md:px-9">
        <div>
          <p className="text-sm font-semibold">어이어이바위게</p>
          <p className="text-muted-foreground mt-2 text-xs">Fan-made Non-profit Project · ©2026</p>
        </div>
        <nav
          aria-label="서비스 안내"
          className="text-muted-foreground flex flex-wrap items-center gap-5 text-xs"
        >
          <Link href="/more/policy" className="inline-flex min-h-10 items-center hover:underline">
            안내 및 약관
          </Link>
          <Link href="/more/report" className="inline-flex min-h-10 items-center hover:underline">
            제보하기
          </Link>
          <Link href="/more/updates" className="inline-flex min-h-10 items-center hover:underline">
            업데이트 내역
          </Link>
        </nav>
      </div>
    </footer>
  );
}
