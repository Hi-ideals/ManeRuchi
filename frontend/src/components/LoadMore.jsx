import { useEffect, useRef } from 'react';
import { Button, Skeleton } from './ui.jsx';

/** Loads the next page when the end of the list comes into view. Shows `children` meanwhile. */
export function LoadMore({ query, children = <Skeleton className="h-28 rounded-3xl" /> }) {
  const ref = useRef(null);
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = query;
  useEffect(() => {
    if (!hasNextPage || isFetchingNextPage || isFetchNextPageError) return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) fetchNextPage(); },
      { rootMargin: '400px' },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  if (!hasNextPage) return null;
  return (
    <div ref={ref} className="pt-3 md:pt-6">
      {isFetchNextPageError
        ? <Button variant="outline" className="w-full" onClick={() => fetchNextPage()}>Load more</Button>
        : children}
    </div>
  );
}
