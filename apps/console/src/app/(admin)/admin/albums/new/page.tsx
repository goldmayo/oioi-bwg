import { AlbumScreenServer } from "../_ui/AlbumScreenServer";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };
export default async function AlbumCreatePage({
  searchParams,
}: { searchParams?: Promise<{ returnTo?: string | string[] }> } = {}) {
  return <AlbumScreenServer returnTo={(await searchParams)?.returnTo} />;
}
