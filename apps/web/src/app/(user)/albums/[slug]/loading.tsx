export default function AlbumDetailLoading() {
  return (
    <div
      role="status"
      aria-label="앨범을 불러오는 중"
      className="mx-auto min-h-[75vh] max-w-[1168px] px-5 py-6 motion-safe:animate-pulse md:px-9 md:py-10"
    >
      <div aria-hidden="true">
        <div className="bg-muted mb-7 h-10 w-32 rounded" />
        <div className="grid gap-8 md:grid-cols-[280px_minmax(0,1fr)] md:gap-14">
          <div className="mx-auto w-full max-w-[320px]">
            <div className="bg-muted aspect-square rounded-xl" />
            <div className="bg-muted mt-5 h-7 w-40 rounded" />
          </div>
          <div className="space-y-4">
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} className="bg-muted h-[66px] rounded-lg" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
