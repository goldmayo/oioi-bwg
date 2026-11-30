export function AlbumDetailSkeleton() {
  return (
    <div
      className="album-detail animate-pulse motion-reduce:animate-none"
      aria-label="앨범을 불러오는 중"
    >
      <div className="album-back" />
      <div className="album-summary" aria-hidden="true">
        <div className="album-cover-placeholder bg-muted" />
        <div className="flex-1 space-y-3">
          <div className="bg-muted h-4 w-1/3 rounded" />
          <div className="bg-muted h-8 w-2/3 rounded" />
          <div className="bg-muted h-4 w-1/4 rounded" />
        </div>
      </div>
      <div className="album-tracks space-y-6" aria-hidden="true">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="bg-muted h-10 rounded" />
        ))}
      </div>
    </div>
  );
}
