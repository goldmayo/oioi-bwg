import type { ReactNode } from "react";

export function focusRecovery(node: HTMLElement | null) {
  node?.focus({ preventScroll: true });
  node?.scrollIntoView?.({ block: "center", container: "nearest" } as ScrollIntoViewOptions);
}

export function EditFormLayout({
  title,
  subtitle,
  thumbnail,
  dirty,
  busy,
  actions,
  children,
}: {
  title: string;
  subtitle: string;
  thumbnail?: ReactNode;
  dirty: boolean;
  busy: boolean;
  actions: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="grid min-w-0 gap-y-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-x-4">
      <header className="flex min-w-0 items-center gap-3.5">
        {thumbnail}
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h1 className="text-xl font-semibold tracking-tight wrap-anywhere">{title}</h1>
            <span
              role="status"
              className="rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 empty:hidden dark:bg-amber-950 dark:text-amber-200"
            >
              {busy ? "처리 중" : dirty ? "저장 안 됨" : null}
            </span>
          </div>
          <p className="text-muted-foreground text-sm wrap-anywhere">{subtitle}</p>
        </div>
      </header>
      <div className="col-span-full min-w-0 space-y-5 border-t pt-5 sm:pt-6 [&_:is(input,button,a)]:scroll-mb-24 sm:[&_:is(input,button,a)]:scroll-mb-4">
        {children}
      </div>
      <footer className="bg-background sticky bottom-0 z-10 flex items-center justify-end gap-2 border-t py-3 sm:static sm:col-start-2 sm:row-start-1 sm:border-0 sm:py-0 max-sm:[&>button:last-child]:flex-1">
        {actions}
      </footer>
    </div>
  );
}
