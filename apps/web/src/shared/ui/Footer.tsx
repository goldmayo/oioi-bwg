import Link from "next/link";
export function Footer() {
  return (
    <footer className="public-footer">
      <p lang="en">Fan-made Non-profit Project</p>
      <nav aria-label="푸터 메뉴">
        <Link href="/more/policy/terms">이용약관</Link>
        <Link href="/more/policy/privacy">개인정보처리방침</Link>
        <Link href="/more/report">제보하기</Link>
      </nav>
      <p lang="en">
        OIOIBAWIGE <span>©2026</span>
      </p>
    </footer>
  );
}
