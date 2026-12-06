import { useCallback, useRef } from "react";
import type { ReactNode, UIEvent } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { NoContent } from "../components/NoContent";
import type { ContentPages } from "./useContentPages";

const PREFETCH_DISTANCE = 500;

/**
 * The results of a compendium search: loading and error states, then a virtualized list (only the cards on
 * screen are drawn) that asks for the next page shortly before the end.
 */
export function ContentResults<T>({
  pages,
  label,
  getKey,
  renderItem,
  emptyHint,
  emptyMessage = "No content to load",
  className,
}: {
  pages: ContentPages<T>;
  /** Plural name, e.g. "creatures". */
  label: string;
  getKey: (item: T) => string;
  renderItem: (item: T) => ReactNode;
  emptyHint?: string;
  emptyMessage?: string;
  /** The scroll area's height limit (default 70% of the screen). */
  className?: string;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const { items, loading, error, hasMore, loadingMore, loadMoreError, loadMore } = pages;
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 190,
    overscan: 5,
    getItemKey: (index) => getKey(items[index]),
  });
  const onScroll = useCallback(
    (event: UIEvent<HTMLDivElement>) => {
      const el = event.currentTarget;
      if (el.scrollHeight - el.scrollTop - el.clientHeight <= PREFETCH_DISTANCE) loadMore();
    },
    [loadMore],
  );

  if (loading) {
    return (
      <div className="flex min-h-[180px] items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600">
        <span className="flex items-center gap-2">
          <Spinner className="h-5 w-5" /> Loading {label}…
        </span>
      </div>
    );
  }
  if (error) {
    return <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">Unable to load {label}: {error}</div>;
  }
  if (items.length === 0) return <NoContent message={emptyMessage} hint={emptyHint} />;

  return (
    <div ref={scrollRef} onScroll={onScroll} aria-label={label} className={cn("max-h-[70vh] overflow-y-auto overscroll-contain pr-1", className)}>
      <div className="relative w-full" style={{ height: `${virtualizer.getTotalSize()}px` }}>
        {virtualizer.getVirtualItems().map((row) => (
          <div
            key={row.key}
            data-index={row.index}
            ref={virtualizer.measureElement}
            className="absolute left-0 top-0 w-full pb-3"
            style={{ transform: `translateY(${row.start}px)` }}
          >
            {renderItem(items[row.index])}
          </div>
        ))}
      </div>
      {loadMoreError ? (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <span>Unable to load more {label}: {loadMoreError}</span>
          <button type="button" onClick={() => loadMore(true)} className="shrink-0 rounded-md border border-red-300 px-3 py-1.5 font-medium hover:bg-red-100">
            Retry
          </button>
        </div>
      ) : loadingMore ? (
        <div className="flex items-center justify-center gap-2 py-3 text-sm text-slate-500">
          <Spinner className="h-4 w-4" /> Loading more {label}…
        </div>
      ) : !hasMore ? (
        <NoContent variant="footer" message="No more content to load" />
      ) : null}
    </div>
  );
}
