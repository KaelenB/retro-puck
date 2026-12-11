import type { ApiState } from "../data";

/** Loading / error / not-found line for a page; null once data is in. */
export function Status({ state, what }: { state: ApiState<unknown>; what: string }) {
  if (state.notFound)
    return (
      <p className="banner" role="alert">
        No such {what}.
      </p>
    );
  if (state.error !== null && state.data === null)
    return (
      <p className="banner error" role="alert">
        Couldn't load {what}: {state.error}
      </p>
    );
  if (state.data === null) return <p className="loading">Loading {what}…</p>;
  return null;
}
