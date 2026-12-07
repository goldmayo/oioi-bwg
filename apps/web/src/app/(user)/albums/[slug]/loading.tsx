export default function AlbumDetailLoading() {
  return (
    <div
      role="status"
      aria-label="앨범을 불러오는 중"
      className="mx-auto min-h-[75vh] max-w-[1168px] px-5 py-6 motion-safe:animate-pulse md:px-9 md:py-10"
    >
      <div aria-hidden="true">
        <div className="bg-muted mb-7 h-11 w-32 rounded" />
        <div className="grid grid-cols-1 items-start gap-8 md:grid-cols-[280px_minmax(0,1fr)] md:gap-14">
          <div className="mx-auto w-full max-w-[320px] min-w-0 md:max-w-none">
            <div className="bg-muted aspect-square rounded-xl" />
            <div className="bg-muted mt-5 h-[30px] w-40 rounded" />
            <div className="bg-muted mt-3 h-5 w-36 rounded" />
            <div className="bg-muted mt-2 h-4 w-28 rounded" />
            <div className="bg-muted mt-6 h-11 w-full rounded" />
          </div>
          <div className="min-w-0">
            <div className="bg-muted mb-2 h-7 w-20 rounded" />
            <div className="bg-card divide-y rounded-xl px-3 md:px-5">
              {Array.from({ length: 6 }, (_, index) => (
                <div
                  key={index}
                  className="flex min-h-[82px] items-center gap-4 px-2 py-4 md:gap-5"
                >
                  <div className="bg-muted h-4 w-6 rounded" />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="bg-muted h-5 w-3/4 rounded" />
                    <div className="bg-muted h-4 w-1/2 rounded" />
                  </div>
                  <div className="bg-muted h-4 w-12 rounded" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
