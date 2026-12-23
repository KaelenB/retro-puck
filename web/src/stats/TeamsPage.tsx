import type {
  RosterGoalie,
  RosterSkater,
  TeamDetail,
  TeamRoster,
  TeamSummary,
} from "@retro-puck/api/views";
import { useState } from "react";
import { FIRST_ANALYTICS_SEASON, LeagueMap } from "../analytics/LeagueMap";
import { RosterPercentiles, TeamProfilePanel } from "../analytics/panels";
import { useApi } from "../data";
import { href } from "../router";
import { DASH, num, plusMinus, seasonLabel, svPct, toi, typeQuery, type GameType } from "./format";
import { GameTypeToggle } from "./GameTypeToggle";
import { LeadersPanel } from "./Leaders";
import { Status } from "./Status";
import { GameCalendar } from "../games/GameCalendar";
import { LineupChart } from "../games/LineupChart";
import { TeamMark } from "../marks";
import {
  Abbr,
  Columns,
  PageHead,
  Panel,
  Stack,
  StatLine,
  Switch,
  TableScroll,
  usePageTitle,
  useSort,
} from "../ui";

const ROSTER_VIEWS = [
  ["box", "Box score"],
  ["percentiles", "League percentiles"],
] as const;

const typeArg = (type: GameType) => ({ type: type === "playoffs" ? type : undefined });

export function TeamList() {
  const state = useApi<TeamSummary[]>("/teams");
  usePageTitle("Teams");
  return (
    <section>
      <PageHead title="Teams" />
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

/** Season id from the route: the path (#/teams/1/20242025) or ?season=, if well formed. */
function seasonArg(value: string | null | undefined): string | null {
  return value != null && /^\d{8}$/.test(value) ? value : null;
}

/**
 * One page per team: the chosen season (latest by default) with its record, roster, schedule
 * and lineup chart, and the franchise's season-by-season history beside it to switch seasons.
 */
export function TeamPage({
  teamId,
  season,
  type,
}: {
  teamId: string;
  season: string | null | undefined;
  type: GameType;
}) {
  const detail = useApi<TeamDetail>(`/teams/${teamId}${typeQuery(type)}`);
  const t = detail.data;
  const asked = seasonArg(season);
  const seasonId = asked ?? (t?.seasons[0] === undefined ? null : String(t.seasons[0].seasonId));
  const roster = useApi<TeamRoster>(
    seasonId === null ? null : `/teams/${teamId}/seasons/${seasonId}${typeQuery(type)}`,
  );
  const r = roster.data;
  const rec = r?.record ?? t?.seasons.find((x) => String(x.seasonId) === seasonId) ?? null;
  const name = t?.name ?? r?.name ?? "Team";
  const label = r?.label ?? rec?.label ?? null;
  usePageTitle(label === null ? name : `${name} ${label}`);
  const seasonHref = (id: string) => href(`teams/${teamId}/${id}`, typeArg(type));
  return (
    <section>
      <PageHead
        title={name}
        crumbs={
          <>
            <a href={href("teams")}>Teams</a>
            {seasonId !== null && (
              <a href={href(`seasons/${seasonId}`, typeArg(type))}>
                {label ?? seasonLabel(Number(seasonId))} season
              </a>
            )}
          </>
        }
        mark={
          t !== null && (
            <TeamMark
              id={t.teamId}
              abbrev={rec?.abbrev ?? t.seasons[0]?.abbrev ?? null}
              name={t.name}
              size="lg"
            />
          )
        }
        meta={rec?.division != null && <p>{rec.division}</p>}
        actions={
          <>
            {t !== null && t.seasons.length > 0 && (
              <label className="season-pick">
                <span className="visually-hidden">Season</span>
                <select
                  value={seasonId ?? ""}
                  onChange={(e) => {
                    window.location.hash = seasonHref(e.target.value);
                  }}
                >
                  {asked !== null && !t.seasons.some((x) => String(x.seasonId) === asked) && (
                    <option value={asked}>{seasonLabel(Number(asked))}</option>
                  )}
                  {t.seasons.map((x) => (
                    <option key={x.seasonId} value={x.seasonId}>
                      {x.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <GameTypeToggle
              path={seasonId === null ? `teams/${teamId}` : `teams/${teamId}/${seasonId}`}
              type={type}
            />
          </>
        }
      >
        {rec !== null && (
          <StatLine
            label="Record"
            stats={[
              {
                label: "Record",
                value: `${String(rec.wins)}-${String(rec.losses)}-${String(rec.otLosses)}${rec.ties > 0 ? `-${String(rec.ties)}` : ""}`,
                feature: true,
              },
              { label: "Points", value: rec.points },
              { label: "GP", value: rec.gp },
              { label: "GF", value: rec.goalsFor },
              { label: "GA", value: rec.goalsAgainst },
              { label: "Diff", value: plusMinus(rec.goalsFor - rec.goalsAgainst) },
            ]}
          />
        )}
      </PageHead>
      <Status state={detail} what="team" />
      {t !== null && t.seasons.length === 0 && asked === null && (
        <p>No games loaded for this team yet.</p>
      )}
      {seasonId !== null && (
        <>
          <Columns layout="main-side">
            <Stack>
              <Status state={roster} what="roster" />
              {r !== null && <Roster r={r} type={type} />}
            </Stack>
            <Stack>
              <GameCalendar kind="team" id={teamId} season={seasonId} />
              {t !== null && t.seasons.length > 0 && (
                <History t={t} current={seasonId} seasonHref={seasonHref} />
              )}
            </Stack>
          </Columns>
          <TeamProfilePanel teamId={teamId} seasonId={seasonId} type={type} />
          {Number(seasonId) >= FIRST_ANALYTICS_SEASON && (
            <LeagueMap key={`map-${seasonId}`} seasonId={seasonId} type={type} team={teamId} />
          )}
          <Columns>
            <LeadersPanel
              key={`team-${seasonId}`}
              title="Team leaders"
              note={label ?? undefined}
              scopes={["skaters", "goalies"]}
              season={seasonId}
              team={teamId}
              type={type}
              top={3}
            />
            <LeadersPanel
              title="Franchise leaders"
              note="All seasons"
              scopes={["skaters", "goalies", "teams"]}
              spans={["career", "single"]}
              season={null}
              team={teamId}
              type={type}
              top={3}
            />
          </Columns>
          {r !== null && <LineupChart teamId={teamId} seasonId={seasonId} type={type} />}
        </>
      )}
    </section>
  );
}

/** Franchise history; the row for the season on screen is marked, the others switch to it. */
function History({
  t,
  current,
  seasonHref,
}: {
  t: TeamDetail;
  current: string;
  seasonHref: (id: string) => string;
}) {
  const ties = t.seasons.some((s) => s.ties > 0);
  return (
    <Panel title="Season by season" tone="blue" note={`${String(t.seasons.length)} seasons`}>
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
            {t.seasons.map((s) => {
              const on = String(s.seasonId) === current;
              return (
                <tr key={s.seasonId} className={on ? "current" : undefined}>
                  <th scope="row">
                    <a href={seasonHref(String(s.seasonId))} aria-current={on ? "page" : undefined}>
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
              );
            })}
          </tbody>
        </table>
      </TableScroll>
    </Panel>
  );
}

/**
 * Skaters and goalies of one team season in one panel, two tables with one header each: their
 * box score totals, or where each stands in the league.
 */
function Roster({ r, type }: { r: TeamRoster; type: GameType }) {
  const [view, setView] = useState<"box" | "percentiles">("box");
  return (
    <Panel
      title="Roster"
      note={`${String(r.skaters.length + r.goalies.length)} players`}
      tools={<Switch label="Roster view" options={ROSTER_VIEWS} value={view} onChange={setView} />}
    >
      {view === "percentiles" ? (
        <RosterPercentiles teamId={String(r.teamId)} seasonId={String(r.seasonId)} type={type} />
      ) : (
        <>
          {r.skaters.length === 0 ? (
            <p className="panel-body muted">No skater stats loaded.</p>
          ) : (
            <RosterSkaters rows={r.skaters} />
          )}
          {r.goalies.length === 0 ? (
            <p className="panel-body muted">No goalie stats loaded.</p>
          ) : (
            <RosterGoalies rows={r.goalies} />
          )}
        </>
      )}
    </Panel>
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
    <TableScroll label="Goalies">
      <table className="stats roster-goalies">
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
  );
}
