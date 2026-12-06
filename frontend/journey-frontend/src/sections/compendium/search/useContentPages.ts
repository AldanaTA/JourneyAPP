import { useCallback, useEffect, useRef, useState } from "react";

export interface ContentPage<T> {
  content: T[];
  totalPages: number;
}

export interface ContentPages<T> {
  items: T[];
  /** The first page of the current search is loading. */
  loading: boolean;
  error: string | null;
  hasMore: boolean;
  loadingMore: boolean;
  loadMoreError: string | null;
  /** Loads the next page; does nothing while loading, at the end, or after a failure (unless retrying). */
  loadMore: (retry?: boolean) => void;
}

/**
 * Pages of search results for one query: the first page whenever {@code queryKey} changes, more on request.
 * Answers for an earlier query are dropped, so typing fast never shows stale results.
 */
export function useContentPages<T>(
  queryKey: string,
  fetchPage: (page: number, size: number) => Promise<ContentPage<T>>,
  pageSize = 15,
): ContentPages<T> {
  const [state, setState] = useState<{ key: string; items: T[]; next: number; hasMore: boolean; error: string | null } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const keyRef = useRef(queryKey);
  const busyRef = useRef(false);
  const fetchRef = useRef(fetchPage);
  useEffect(() => {
    fetchRef.current = fetchPage;
  });

  useEffect(() => {
    keyRef.current = queryKey;
    let current = true;
    fetchRef
      .current(0, pageSize)
      .then((page) => {
        if (!current) return;
        setState({ key: queryKey, items: page.content, next: 1, hasMore: 1 < page.totalPages, error: null });
        setLoadMoreError(null);
      })
      .catch((reason: unknown) => {
        if (current) setState({ key: queryKey, items: [], next: 0, hasMore: false, error: reason instanceof Error ? reason.message : "Could not load" });
      });
    return () => {
      current = false;
    };
  }, [queryKey, pageSize]);

  const loading = state === null || state.key !== queryKey;

  const loadMore = useCallback(
    (retry = false) => {
      if (!state || state.key !== queryKey || !state.hasMore || busyRef.current || (loadMoreError && !retry)) return;
      busyRef.current = true;
      setLoadingMore(true);
      setLoadMoreError(null);
      const key = queryKey;
      fetchRef
        .current(state.next, pageSize)
        .then((page) => {
          if (keyRef.current !== key) return;
          setState((previous) =>
            previous && previous.key === key
              ? { ...previous, items: [...previous.items, ...page.content], next: previous.next + 1, hasMore: previous.next + 1 < page.totalPages }
              : previous,
          );
        })
        .catch((reason: unknown) => {
          if (keyRef.current === key) setLoadMoreError(reason instanceof Error ? reason.message : "Could not load more");
        })
        .finally(() => {
          busyRef.current = false;
          setLoadingMore(false);
        });
    },
    [state, queryKey, loadMoreError, pageSize],
  );

  return {
    items: loading ? [] : state.items,
    loading,
    error: loading ? null : state.error,
    hasMore: !loading && state.hasMore,
    loadingMore,
    loadMoreError,
    loadMore,
  };
}
