import { AuthGate } from "./AuthGate";
import { CoveragePage } from "./coverage/CoveragePage";
import { GamePage } from "./games/GamePage";
import { SettingsPage } from "./settings/SettingsPage";
import { href, useRoute, type Route } from "./router";
import { gameTypeOf } from "./stats/format";
import { LeadersPage, leaderFilterOf } from "./stats/Leaders";
import { PlayerPage, PlayerSearch } from "./stats/PlayersPage";
import { SeasonList, SeasonPage } from "./stats/SeasonsPage";
import { StandingsPage, viewOf } from "./stats/StandingsPage";
import { TeamList, TeamPage } from "./stats/TeamsPage";
import { Icon } from "./ui";

const SECTIONS = [
  ["seasons", "Seasons"],
  ["standings", "Standings"],
  ["teams", "Teams"],
  ["players", "Players"],
  ["coverage", "Coverage"],
  ["settings", "Settings"],
] as const;

function Page({ route }: { route: Route }) {
  const [section = "seasons", id, sub] = route.parts;
  const type = gameTypeOf(route.query);
  switch (section) {
    case "teams":
      if (id === undefined) return <TeamList />;
      return (
        <TeamPage key={id} teamId={id} season={sub ?? route.query.get("season")} type={type} />
      );
    case "players":
      if (id === undefined) return <PlayerSearch initial={route.query.get("q") ?? ""} />;
      return <PlayerPage playerId={id} type={type} />;
    case "games":
      if (id === undefined) return <TeamList />;
      return <GamePage key={id} gameId={id} />;
    case "leaders":
      return (
        <LeadersPage
          f={leaderFilterOf(id ?? "skaters", route.query, type)}
          stat={sub ?? "points"}
        />
      );
    case "standings":
      return <StandingsPage season={route.query.get("season")} view={viewOf(route.query)} />;
    case "coverage":
      return <CoveragePage />;
    case "settings":
      return <SettingsPage />;
    default:
      if (id === undefined) return <SeasonList />;
      return <SeasonPage seasonId={id} type={type} />;
  }
}

function Masthead({ current }: { current: string | null }) {
  return (
    <header className="masthead">
      <div className="masthead-inner">
        <a className="wordmark" href={href("seasons")}>
          <Icon name="puck" />
          <h1>retro-puck</h1>
        </a>
        {current !== null && (
          <nav className="site-nav" aria-label="Sections">
            <ul>
              {SECTIONS.map(([path, label]) => (
                <li key={path}>
                  <a href={href(path)} aria-current={current === path ? "page" : undefined}>
                    <Icon name={path} />
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        )}
        <p className="tagline">Every season, every box score</p>
      </div>
    </header>
  );
}

export function App() {
  const route = useRoute();
  const first = route.parts[0] ?? "seasons";
  // Leaderboards belong to the team or season they were opened from.
  const current = first === "leaders" ? (route.query.has("team") ? "teams" : "seasons") : first;
  return (
    <AuthGate signedOut={<Masthead current={null} />}>
      <Masthead current={current} />
      <main className="page">
        <Page route={route} />
      </main>
    </AuthGate>
  );
}
