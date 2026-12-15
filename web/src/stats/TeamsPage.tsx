import type {
  RosterGoalie,
  RosterSkater,
  TeamDetail,
  TeamRoster,
  TeamSummary,
} from "@retro-puck/api/views";
import { useApi } from "../data";
import { href } from "../router";
import { DASH, num, plusMinus, seasonLabel, svPct, toi, typeQuery, type GameType } from "./format";
import { GameTypeToggle } from "./GameTypeToggle";
import { Status } from "./Status";
import { GameCalendar } from "../games/GameCalendar";
import { LineupChart } from "../games/LineupChart";
import { TeamMark } from "../marks";
import { Abbr, Panel, TableScroll, usePageTitle, useSort } from "../ui";

const typeArg = (type: GameType) => ({ type: type === "playoffs" ? type : undefined });

export function TeamList() {
  const state = useApi<TeamSummary[]>("/teams");
  usePageTitle("Teams");
  return (
    <section>
      <header className="page-head">
        <h2>Teams</h2>
      </header>
      <Status state={state} what="teams" />
      {state.data?.length === 0 && <p>No teams loaded yet. Acquisition adds them as it runs.</p>}
      {state.data !== null && state.data.length > 0 && (
        <ul className="card-grid">
          {state.data.map((t) => (
            <li key={t.teamId} className="card">
              <TeamMark id={t.teamId} abbrev={t.abbrev} name={t.name} />
              <div className="card-body">
                <a className="card-title" href={href(`teams/${String(t.teamId)}`)}>
                  {t.name}
                </a>
                {t.firstSeason !== null && t.lastSeason !== null && (
                  <span className="card-meta">
                    {seasonLabel(t.firstSeason)} to {seasonLabel(t.lastSeason)}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function TeamPage({ teamId, type }: { teamId: string; type: GameType }) {
  const state = useApi<TeamDetail>(`/teams/${teamId}${typeQuery(type)}`);
  const t = state.data;
  const ties = t?.seasons.some((s) => s.ties > 0) ?? false;
  usePageTitle(t?.name ?? "Team");
  return (
    <section>
      <header className="page-head">
        <p className="crumbs">
          <a href={href("teams")}>Teams</a>
        </p>
        <div className="title-row">
          {t !== null && (
            <TeamMark id={t.teamId} abbrev={t.seasons[0]?.abbrev ?? null} name={t.name} size="lg" />
          )}
          <h2>{t?.name ?? "Team"}</h2>
        </div>
        <GameTypeToggle path={`teams/${teamId}`} type={type} />
      </header>
      <Status state={state} what="team" />
      {t !== null && <GameCalendar kind="team" id={teamId} />}
      {t !== null &&
        (t.seasons.length === 0 ? (
          <p>No games loaded for this team yet.</p>
        ) : (
          <Panel title="Season by season" note={`${String(t.seasons.length)} seasons`}>
            <TableScroll label="Season by season">
              <table className="stats">
                <thead>
                  <tr>
                    <th scope="col">Season</th>
                    {(["GP", "W", "L", "OTL"] as const).map((k) => (
                      <th key={k} scope="col">
                        <Abbr k={k} />
                      </th>
                    ))}
                    {ties && (
                      <th scope="col">
                        <Abbr k="T" />
                      </th>
                    )}
                    {(["PTS", "GF", "GA", "DIFF"] as const).map((k) => (
                      <th key={k} scope="col">
                        <Abbr k={k} />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {t.seasons.map((s) => (
                    <tr key={s.seasonId}>
                      <th scope="row">
                        <a href={href(`teams/${teamId}/${String(s.seasonId)}`, typeArg(type))}>
                          {s.label}
                        </a>
                      </th>
                      <td>{s.gp}</td>
                      <td>{s.wins}</td>
                      <td>{s.losses}</td>
                      <td>{s.otLosses}</td>
                      {ties && <td>{s.ties}</td>}
                      <td className="em">{s.points}</td>
                      <td>{s.goalsFor}</td>
                      <td>{s.goalsAgainst}</td>
                      <td>{plusMinus(s.goalsFor - s.goalsAgainst)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroll>
          </Panel>
        ))}
    </section>
  );
}

export function RosterPage({
  teamId,
  seasonId,
  type,
}: {
  teamId: string;
  seasonId: string;
  type: GameType;
}) {
  const state = useApi<TeamRoster>(`/teams/${teamId}/seasons/${seasonId}${typeQuery(type)}`);
  const r = state.data;
  usePageTitle(r === null ? "Team" : `${r.name} ${r.label}`);
  return (
    <section>
      <header className="page-head">
        <p className="crumbs">
          <a href={href(`teams/${teamId}`, typeArg(type))}>{r?.name ?? "Team"}</a>
          <a href={href(`seasons/${seasonId}`, typeArg(type))}>{r?.label ?? seasonId} season</a>
        </p>
        <div className="title-row">
          {r !== null && (
            <TeamMark id={r.teamId} abbrev={r.record?.abbrev ?? null} name={r.name} size="lg" />
          )}
          <h2>
            {r?.name ?? "Team"} {r?.label ?? ""}
          </h2>
        </div>
        <GameTypeToggle path={`teams/${teamId}/${seasonId}`} type={type} />
      </header>
      <Status state={state} what="roster" />
      {r !== null && (
        <>
          {r.record !== null && (
            <dl className="tiles" aria-label="Record">
              <div className="tile feature">
                <dt>Record</dt>
                <dd>
                  {r.record.wins}-{r.record.losses}-{r.record.otLosses}
                  {r.record.ties > 0 && `-${String(r.record.ties)}`}
                </dd>
              </div>
              <div className="tile">
                <dt>Points</dt>
                <dd>{r.record.points}</dd>
              </div>
              <div className="tile">
                <dt>Goals for</dt>
                <dd>{r.record.goalsFor}</dd>
              </div>
              <div className="tile">
                <dt>Goals against</dt>
                <dd>{r.record.goalsAgainst}</dd>
              </div>
            </dl>
          )}
          {r.skaters.length === 0 ? (
            <p>No skater stats loaded.</p>
          ) : (
            <RosterSkaters rows={r.skaters} />
          )}
          {r.goalies.length === 0 ? (
            <p>No goalie stats loaded.</p>
          ) : (
            <RosterGoalies rows={r.goalies} />
          )}
          <LineupChart teamId={teamId} seasonId={seasonId} type={type} />
        </>
      )}
    </section>
  );
}

const SKATER_SORT: Record<string, (p: RosterSkater) => number | null> = {
  gp: (p) => p.gp,
  goals: (p) => p.goals,
  assists: (p) => p.assists,
  points: (p) => p.points,
  plusMinus: (p) => p.plusMinus,
  pim: (p) => p.pim,
  shots: (p) => p.shots,
  toi: (p) => p.toiPerGame,
};

function RosterSkaters({ rows }: { rows: RosterSkater[] }) {
  const { rows: sorted, header } = useSort(rows, SKATER_SORT);
  return (
    <Panel title="Skaters">
      <TableScroll label="Skaters">
        <table className="stats">
          <thead>
            <tr>
              <th scope="col">Player</th>
              <th scope="col">
                <Abbr k="Pos" />
              </th>
              {header("gp", <Abbr k="GP" />)}
              {header("goals", <Abbr k="G" />)}
              {header("assists", <Abbr k="A" />)}
              {header("points", <Abbr k="P" />)}
              {header("plusMinus", <Abbr k="+/-" />)}
              {header("pim", <Abbr k="PIM" />)}
              {header("shots", <Abbr k="S" />)}
              {header("toi", <Abbr k="TOI/GP" />)}
            </tr>
          </thead>
          <tbody>
            {sorted.map((p) => (
              <tr key={p.playerId}>
                <th scope="row">
                  <a href={href(`players/${String(p.playerId)}`)}>{p.name}</a>
                </th>
                <td>{p.position ?? DASH}</td>
                <td>{p.gp}</td>
                <td>{p.goals}</td>
                <td>{p.assists}</td>
                <td className="em">{p.points}</td>
                <td>{plusMinus(p.plusMinus)}</td>
                <td>{p.pim}</td>
                <td>{p.shots}</td>
                <td>{toi(p.toiPerGame)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroll>
    </Panel>
  );
}

const GOALIE_SORT: Record<string, (g: RosterGoalie) => number | null> = {
  gp: (g) => g.gp,
  wins: (g) => g.wins,
  losses: (g) => g.losses,
  otLosses: (g) => g.otLosses,
  shutouts: (g) => g.shutouts,
  svPct: (g) => g.svPct,
  gaa: (g) => g.gaa,
};

function RosterGoalies({ rows }: { rows: RosterGoalie[] }) {
  const { rows: sorted, header } = useSort(rows, GOALIE_SORT, ["gaa"]);
  return (
    <Panel title="Goalies" tone="blue">
      <TableScroll label="Goalies">
        <table className="stats">
          <thead>
            <tr>
              <th scope="col">Goalie</th>
              {header("gp", <Abbr k="GP" />)}
              {header("wins", <Abbr k="W" />)}
              {header("losses", <Abbr k="L" />)}
              {header("otLosses", <Abbr k="OTL" />)}
              {header("shutouts", <Abbr k="SO" />)}
              {header("svPct", <Abbr k="SV%" />)}
              {header("gaa", <Abbr k="GAA" />)}
            </tr>
          </thead>
          <tbody>
            {sorted.map((g) => (
              <tr key={g.playerId}>
                <th scope="row">
                  <a href={href(`players/${String(g.playerId)}`)}>{g.name}</a>
                </th>
                <td>{g.gp}</td>
                <td>{g.wins}</td>
                <td>{g.losses}</td>
                <td>{g.otLosses}</td>
                <td>{g.shutouts}</td>
                <td className="em">{svPct(g.svPct)}</td>
                <td>{num(g.gaa, 2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroll>
    </Panel>
  );
}
