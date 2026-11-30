import { BrandLogo } from "./brand-logo";
import { NavLinks } from "./NavLinks";
export function GlobalNav() {
  return (
    <header className="public-desktop-header hidden md:block">
      <div className="public-header-inner">
        <BrandLogo />
        <NavLinks />
      </div>
    </header>
  );
}
