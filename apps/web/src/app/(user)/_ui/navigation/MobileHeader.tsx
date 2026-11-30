import { BrandLogo } from "./brand-logo";
export function MobileHeader() {
  return (
    <header className="public-mobile-header md:hidden">
      <BrandLogo />
    </header>
  );
}
