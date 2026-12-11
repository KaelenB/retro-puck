import { href } from "../router";
import type { GameType } from "./format";

/** Regular season / Playoffs switch that keeps the current page. */
export function GameTypeToggle({ path, type }: { path: string; type: GameType }) {
  return (
    <nav className="toggle" aria-label="Game type">
      <a href={href(path)} aria-current={type === "regular" ? "page" : undefined}>
        Regular season
      </a>
      <a
        href={href(path, { type: "playoffs" })}
        aria-current={type === "playoffs" ? "page" : undefined}
      >
        Playoffs
      </a>
    </nav>
  );
}
