import { useCallback, useEffect, useRef, useState } from 'react';

type State<T> = { data?: T; error: Error | null; loadedFor: string | null };

const toError = (e: unknown) => (e instanceof Error ? e : new Error(String(e)));

/**
 * Minimal data-fetching hook: loads on mount and whenever `deps` change (compared by value),
 * and exposes pull-to-refresh. `deps` must be JSON-serializable.
 */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const key = JSON.stringify(deps);
  const fnRef = useRef(fn);
  const [state, setState] = useState<State<T>>({ error: null, loadedFor: null });
  const [refreshing, setRefreshing] = useState(false);

  // Declared before the loading effect so it always sees the latest closure.
  useEffect(() => {
    fnRef.current = fn;
  });

  useEffect(() => {
    let cancelled = false;
    fnRef.current().then(
      (data) => !cancelled && setState({ data, error: null, loadedFor: key }),
      (e) => !cancelled && setState((s) => ({ ...s, error: toError(e), loadedFor: key })),
    );
    return () => {
      cancelled = true;
    };
  }, [key]);

  const refresh = useCallback(() => {
    setRefreshing(true);
    fnRef.current()
      .then(
        (data) => setState({ data, error: null, loadedFor: key }),
        (e) => setState((s) => ({ ...s, error: toError(e) })),
      )
      .finally(() => setRefreshing(false));
  }, [key]);

  /** Reload without the pull-to-refresh spinner (after an action on the screen: a vote, a post, a delete). */
  const reload = useCallback(() => {
    fnRef.current().then(
      (data) => setState({ data, error: null, loadedFor: key }),
      (e) => setState((s) => ({ ...s, error: toError(e) })),
    );
  }, [key]);

  // Previous data stays visible while new filters load; `loading` is true until this key resolves.
  return { data: state.data, error: state.error, loading: state.loadedFor !== key, refreshing, refresh, reload };
}
