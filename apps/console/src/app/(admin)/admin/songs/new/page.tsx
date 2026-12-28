import { SongScreenServer } from "../_ui/SongScreenServer";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default async function SongCreatePage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string | string[] }>;
}) {
  return <SongScreenServer mode="create" returnTo={(await searchParams).returnTo} />;
}
