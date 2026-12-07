export function BrandLogo() {
  return (
    <span className="inline-flex min-h-11 items-center gap-3">
      <span aria-hidden="true" className="flex h-7 items-center gap-[3px]">
        <span className="h-[18px] w-1 rounded-full bg-white" />
        <span className="bg-qwer-w h-[26px] w-1 rounded-full" />
        <span className="bg-qwer-e h-[22px] w-1 rounded-full" />
        <span className="bg-qwer-r h-[13px] w-1 rounded-full" />
      </span>
      <span className="text-foreground text-base font-bold tracking-[-0.04em] md:text-lg">
        어이어이바위게
      </span>
    </span>
  );
}
