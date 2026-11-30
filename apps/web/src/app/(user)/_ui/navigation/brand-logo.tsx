import Link from "next/link";
export function BrandLogo() {
  return (
    <Link href="/" prefetch={false} className="public-brand" aria-label="OIOIBWG 홈">
      <i aria-hidden="true" />
      <strong>
        <span>O</span>
        <span className="text-qwer-w">I</span>
        <span className="text-qwer-e">O</span>
        <span className="text-qwer-r">I</span>BWG
      </strong>
    </Link>
  );
}
