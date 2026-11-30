export function AlbumListSkeleton() {
  return (
    <section className="home-catalog" aria-label="앨범을 불러오는 중">
      <h2>응원법</h2>
      <ul className="home-albums" aria-hidden="true">
        {Array.from({ length: 8 }, (_, i) => (
          <li key={i}>
            <div className="home-album animate-pulse motion-reduce:animate-none">
              <div className="home-cover-placeholder bg-muted" />
              <span className="home-album-copy">
                <span className="bg-muted block h-5 w-3/4 rounded" />
                <span className="bg-muted mt-2 block h-3 w-1/2 rounded" />
              </span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
