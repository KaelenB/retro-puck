import { AuthGate } from "./AuthGate";
import { CoveragePage } from "./coverage/CoveragePage";
import { href, useRoute, type Route } from "./router";
import { gameTypeOf } from "./stats/format";
import { PlayerPage, PlayerSearch } from "./stats/PlayersPage";
import { SeasonList, SeasonPage } from "./stats/SeasonsPage";
import "./stats/stats.css";
import { RosterPage, TeamList, TeamPage } from "./stats/TeamsPage";

const SECTIONS = [
  ["seasons", "Seasons"],
  ["teams", "Teams"],
  ["players", "Players"],
  ["coverage", "Coverage"],
] as const;

function Page({ route }: { route: Route }) {
  const [section = "seasons", id, sub] = route.parts;
  const type = gameTypeOf(route.query);
  switch (section) {
    case "teams":
      if (id === undefined) return <TeamList />;
      if (sub === undefined) return <TeamPage key={id} teamId={id} type={type} />;
      return <RosterPage teamId={id} seasonId={sub} type={type} />;
    case "players":
      if (id === undefined) return <PlayerSearch initial={route.query.get("q") ?? ""} />;
      return <PlayerPage playerId={id} type={type} />;
    case "coverage":
      return <CoveragePage />;
    default:
      if (id === undefined) return <SeasonList />;
      return <SeasonPage seasonId={id} type={type} />;
  }
}

export function App() {
  const route = useRoute();
  const current = route.parts[0] ?? "seasons";
  return (
    <main>
      <h1>retro-puck</h1>
      <AuthGate>
        <nav className="site-nav" aria-label="Sections">
          {SECTIONS.map(([path, label]) => (
            <a key={path} href={href(path)} aria-current={current === path ? "page" : undefined}>
              {label}
            </a>
          ))}
        </nav>
        <Page route={route} />
      </AuthGate>
    </main>
  );
}
