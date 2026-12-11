import { AlbumScreenServer } from "../../_ui/AlbumScreenServer";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };
export default async function AlbumEditPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ returnTo?: string | string[] }>;
}) {
  const { id } = await params;
  return <AlbumScreenServer id={id} returnTo={(await searchParams)?.returnTo} />;
}
