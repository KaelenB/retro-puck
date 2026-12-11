import { useEffect, useState } from "react";
import { apiFetch } from "./auth";

/** Responses already seen this session, so going back to a page is instant. Data changes at
 * most every 15 minutes (mart refresh), and each visit still revalidates in the background. */
const cache = new Map<string, unknown>();

export function clearApiCache(): void {
  cache.clear();
}

export class NotFoundError extends Error {}

export interface ApiState<T> {
  data: T | null;
  error: string | null;
  notFound: boolean;
}

/** GET /api{path}; null path means nothing to load yet. */
export function useApi<T>(path: string | null): ApiState<T> {
  const cached = path === null ? undefined : (cache.get(path) as T | undefined);
  const [state, setState] = useState<{ path: string | null } & ApiState<T>>({
    path,
    data: cached ?? null,
    error: null,
    notFound: false,
  });

  useEffect(() => {
    if (path === null) return;
    const controller = new AbortController();
    apiFetch(`/api${path}`, { signal: controller.signal })
      .then(async (res) => {
        if (res.status === 404) throw new NotFoundError("not found");
        if (!res.ok) throw new Error(`request failed: ${String(res.status)}`);
        const body = (await res.json()) as T;
        cache.set(path, body);
        setState({ path, data: body, error: null, notFound: false });
      })
      .catch((e: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          path,
          data: null,
          error: e instanceof Error ? e.message : String(e),
          notFound: e instanceof NotFoundError,
        });
      });
    return () => {
      controller.abort();
    };
  }, [path]);

  // A new path shows its cached copy (or nothing) until its own request lands.
  if (state.path !== path) return { data: cached ?? null, error: null, notFound: false };
  return state;
}
