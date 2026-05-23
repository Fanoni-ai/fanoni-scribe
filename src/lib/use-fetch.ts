/* Tiny data-fetch hook. Returns loading/error/data and a refetch.
 * Avoids pulling in React Query for one screen each — but the shape is
 * compatible so swapping in TanStack Query later is trivial.
 */
import { useEffect, useState, useCallback, useRef } from 'react';
import { ApiError } from './api';

interface State<T> {
  data: T | undefined;
  error: ApiError | Error | null;
  loading: boolean;
  refetch(): void;
}

export function useFetch<T>(
  key: string,
  fn: (signal: AbortSignal) => Promise<T>,
  deps: ReadonlyArray<unknown> = [],
): State<T> {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<ApiError | Error | null>(null);
  const [loading, setLoading] = useState(true);
  const tick = useRef(0);

  const run = useCallback(() => {
    const myTick = ++tick.current;
    const ac = new AbortController();
    setLoading(true);
    setError(null);
    fn(ac.signal)
      .then((d) => {
        if (myTick !== tick.current) return;
        setData(d);
      })
      .catch((e) => {
        if (myTick !== tick.current) return;
        if ((e as { name?: string })?.name === 'AbortError') return;
        setError(e as Error);
      })
      .finally(() => {
        if (myTick !== tick.current) return;
        setLoading(false);
      });
    return () => ac.abort();
    // We intentionally key by `key` + supplied deps to avoid refetch loops.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ...deps]);

  useEffect(() => run(), [run]);

  return { data, error, loading, refetch: run };
}
