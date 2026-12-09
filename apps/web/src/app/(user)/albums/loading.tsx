export default function AlbumsLoading() {
  return (
    <div
      role="status"
      aria-label="앨범을 불러오는 중"
      className="mx-auto max-w-[1168px] px-5 py-6 motion-safe:animate-pulse md:px-9 md:py-9"
    >
      <div className="bg-muted mb-6 h-9 w-48 rounded-lg" aria-hidden="true" />
      <div className="bg-muted mb-8 h-11 w-full rounded-lg" aria-hidden="true" />
      <div
        className="bg-muted mx-auto size-[clamp(190px,54vw,420px)] rounded-xl"
        aria-hidden="true"
      />
      <div className="bg-muted mx-auto mt-8 h-8 w-48 rounded-lg" aria-hidden="true" />
      <div className="bg-muted mx-auto mt-6 h-12 max-w-xl rounded-lg" aria-hidden="true" />
    </div>
  );
}
