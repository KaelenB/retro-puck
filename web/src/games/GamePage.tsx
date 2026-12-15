import type {
  GameDetail,
  GameGoalie,
  GamePlayerRef,
  GameSide,
  GameSkater,
  ShotPoint,
} from "@retro-puck/api/game-views";
import { useApi } from "../data";
import { TeamMark } from "../marks";
import { href } from "../router";
import { count, DASH, dateLabel, fractionPct, plusMinus, svPct, toi } from "../stats/format";
import { Status } from "../stats/Status";
import { Abbr, Panel, TableScroll, usePageTitle, useSort } from "../ui";
import { startTime } from "./calendar";
import { ShiftChart } from "./ShiftChart";
import "./games.css";

const code = (s: GameSide) => s.abbrev ?? s.name.slice(0, 3).toUpperCase();

const gameDate = (date: string) => dateLabel(date, "long");

function status(g: GameDetail): string {
  if (g.home.score !== null) {
    const extra =
      g.lastPeriodType === "OT" || g.lastPeriodType === "SO" ? `/${g.lastPeriodType}` : "";
    return `Final${extra}`;
  }
  if (g.state === "PPD") return "Postponed";
  if (g.state === "LIVE" || g.state === "CRIT") return "Live";
  return startTime(g.startTimeUtc) ?? "Scheduled";
}

function Player({ p }: { p: GamePlayerRef }) {
  return (
    <>
      <a href={href(`players/${String(p.playerId)}`)}>{p.name}</a>
      {p.total !== null && <span className="muted"> ({p.total})</span>}
    </>
  );
}

function Scoreboard({ g }: { g: GameDetail }) {
  const final = g.home.score !== null && g.away.score !== null;
  const side = (s: GameSide, where: "away" | "home") => {
    const won =
      final &&
      s.score === Math.max(g.home.score ?? 0, g.away.score ?? 0) &&
      g.home.score !== g.away.score;
    return (
      <div className={`sb-team ${where}${won ? " won" : ""}`}>
        <TeamMark id={s.teamId} abbrev={s.abbrev} name={s.name} size="lg" />
        <div className="sb-name">
          <span className="sb-where">{where === "away" ? "Away" : "Home"}</span>
          <a href={href(`teams/${String(s.teamId)}`)}>{s.name}</a>
        </div>
        <span className="sb-score" aria-label={`${s.name} ${String(s.score ?? "")}`}>
          {s.score ?? DASH}
        </span>
      </div>
    );
  };
  return (
    <section className="panel scoreboard" aria-label="Score">
      <div className="sb-status">
        <span className="sb-state">{status(g)}</span>
        {g.gameType === 3 && <span className="sb-tag">Playoffs</span>}
        {g.specialEvent !== null && <span className="sb-tag">{g.specialEvent}</span>}
      </div>
      <div className="sb-teams">
        {side(g.away, "away")}
        <span className="sb-at" aria-hidden="true">
          at
        </span>
        {side(g.home, "home")}
      </div>
      <p className="sb-meta">
        {gameDate(g.date)}
        {g.venue !== null && ` · ${g.venue}`}
      </p>
    </section>
  );
}

function Periods({ g }: { g: GameDetail }) {
  if (g.periods.length === 0) return null;
  const rows: [GameSide, "away" | "home"][] = [
    [g.away, "away"],
    [g.home, "home"],
  ];
  const so = g.shootout.length > 0;
  // Goals and shots share one table so their period columns line up; each half starts with
  // its own header row.
  const head = (what: "goals" | "shots") => (
    <tr className={what === "goals" ? undefined : "subhead"}>
      <th scope="col">{what === "goals" ? "Goals" : "Shots"}</th>
      {g.periods.map((p) => (
        <th key={p.period} scope="col">
          {p.period}
        </th>
      ))}
      {so && <th scope="col">{what === "goals" ? "SO" : ""}</th>}
      <th scope="col">T</th>
    </tr>
  );
  const body = (what: "goals" | "shots") =>
    rows.map(([s, k]) => (
      <tr key={`${what}-${k}`}>
        <th scope="row">{code(s)}</th>
        {g.periods.map((p) => (
          <td key={p.period}>{p[k][what]}</td>
        ))}
        {so && (
          <td>
            {what === "goals"
              ? g.shootout.filter((a) => a.scored && a.teamId === s.teamId).length
              : ""}
          </td>
        )}
        <td className="em">
          {what === "goals" && s.score !== null
            ? s.score
            : g.periods.reduce((a, p) => a + p[k][what], 0)}
        </td>
      </tr>
    ));
  return (
    <Panel title="By period" tone="blue">
      <TableScroll label="Goals and shots by period">
        <table className="stats periods">
          <thead>{head("goals")}</thead>
          <tbody>{body("goals")}</tbody>
          <tbody>
            {head("shots")}
            {body("shots")}
          </tbody>
        </table>
      </TableScroll>
    </Panel>
  );
}

function TeamStats({ g }: { g: GameDetail }) {
  if (g.teamStats.length === 0) return null;
  const fmt = (v: number | null, pct: boolean) => (pct ? fractionPct(v, { sign: true }) : count(v));
  return (
    <Panel title="Team stats">
      <div className="panel-body">
        <div className="vs-head" aria-hidden="true">
          <span>{code(g.away)}</span>
          <span>{code(g.home)}</span>
        </div>
        <dl className="vs">
          {g.teamStats.map((s) => {
            const pct = s.format === "pct";
            const a = s.away ?? 0;
            const h = s.home ?? 0;
            const share = a + h === 0 ? 50 : (100 * a) / (a + h);
            return (
              <div key={s.label} className="vs-row">
                <dt>{s.label}</dt>
                <dd>
                  <span className="vs-val" aria-label={`${g.away.name} ${fmt(s.away, pct)}`}>
                    {fmt(s.away, pct)}
                  </span>
                  <span className="vs-bar" aria-hidden="true">
                    <span style={{ width: `${share.toFixed(1)}%` }} />
                  </span>
                  <span className="vs-val" aria-label={`${g.home.name} ${fmt(s.home, pct)}`}>
                    {fmt(s.home, pct)}
                  </span>
                </dd>
              </div>
            );
          })}
        </dl>
      </div>
    </Panel>
  );
}

function Scoring({ g }: { g: GameDetail }) {
  if (g.goals.length === 0 && g.shootout.length === 0) return null;
  const periods = [...new Set(g.goals.map((x) => x.period))];
  const team = (id: number | null) => (id === g.home.teamId ? g.home : g.away);
  return (
    <Panel title="Scoring">
      <div className="panel-body events">
        {periods.map((p) => (
          <section key={p}>
            <h4>
              {p.endsWith("OT")
                ? `${p} overtime`.replace("OT overtime", "Overtime")
                : `${p} period`}
            </h4>
            <ol>
              {g.goals
                .filter((x) => x.period === p)
                .map((x, i) => (
                  <li key={i} className="event">
                    <span className="ev-time">{toi(x.time)}</span>
                    <TeamMark
                      id={x.teamId}
                      abbrev={team(x.teamId).abbrev}
                      name={team(x.teamId).name}
                      size="sm"
                    />
                    <span className="ev-body">
                      {x.scorer === null ? "Goal" : <Player p={x.scorer} />}
                      {x.strength !== null && x.strength !== "EV" && (
                        <span className="ev-tag">{x.strength}</span>
                      )}
                      <span className="ev-sub">
                        {x.assists.length === 0 ? (
                          "Unassisted"
                        ) : (
                          <>
                            Assists:{" "}
                            {x.assists.map((a, j) => (
                              <span key={a.playerId}>
                                {j > 0 && ", "}
                                <Player p={a} />
                              </span>
                            ))}
                          </>
                        )}
                        {x.shotType !== null && ` · ${x.shotType}`}
                      </span>
                    </span>
                    {x.awayScore !== null && x.homeScore !== null && (
                      <span className="ev-score">
                        {x.awayScore}-{x.homeScore}
                      </span>
                    )}
                  </li>
                ))}
            </ol>
          </section>
        ))}
        {g.shootout.length > 0 && (
          <section>
            <h4>Shootout</h4>
            <ol>
              {g.shootout.map((a, i) => (
                <li key={i} className="event">
                  <span className="ev-time">{i + 1}</span>
                  <TeamMark
                    id={a.teamId ?? 0}
                    abbrev={team(a.teamId).abbrev}
                    name={team(a.teamId).name}
                    size="sm"
                  />
                  <span className="ev-body">
                    {a.shooter === null ? "Shooter" : <Player p={a.shooter} />}
                  </span>
                  <span className={a.scored ? "ev-score" : "ev-score muted"}>
                    {a.scored ? "Goal" : "No goal"}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </Panel>
  );
}

function Penalties({ g }: { g: GameDetail }) {
  if (g.penalties.length === 0) return null;
  const team = (id: number | null) =>
    id === g.home.teamId ? g.home : id === g.away.teamId ? g.away : null;
  return (
    <Panel title="Penalties" tone="blue" note={String(g.penalties.length)}>
      <TableScroll label="Penalties">
        <table className="stats penalties">
          <thead>
            <tr>
              <th scope="col">Time</th>
              <th scope="col" className="text">
                Team
              </th>
              <th scope="col" className="text">
                Player
              </th>
              <th scope="col" className="text">
                Infraction
              </th>
              <th scope="col">
                <Abbr k="Min" />
              </th>
            </tr>
          </thead>
          <tbody>
            {g.penalties.map((p, i) => {
              const t = team(p.teamId);
              return (
                <tr key={i}>
                  <th scope="row">
                    {p.period} {toi(p.time)}
                  </th>
                  <td className="text">{t === null ? DASH : code(t)}</td>
                  <td className="text">{p.player === null ? "Bench" : <Player p={p.player} />}</td>
                  <td className="text">
                    {p.infraction === null
                      ? ""
                      : p.infraction.charAt(0).toUpperCase() + p.infraction.slice(1)}
                  </td>
                  <td>{p.minutes ?? DASH}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableScroll>
    </Panel>
  );
}

/** Rink outline in NHL feet: 200 x 85, centre at 0,0. Original line drawing, no logos. */
function Rink({ shots, g }: { shots: ShotPoint[]; g: GameDetail }) {
  const circles: [number, number][] = [
    [-69, -22],
    [-69, 22],
    [69, -22],
    [69, 22],
  ];
  return (
    <svg className="rink" viewBox="-102 -44.5 204 89" role="img" aria-labelledby="rink-title">
      <title id="rink-title">
        Shot map: {g.away.name} shooting left, {g.home.name} shooting right
      </title>
      <rect className="ice" x={-100} y={-42.5} width={200} height={85} rx={28} />
      <line className="red-line" x1={0} y1={-42.5} x2={0} y2={42.5} />
      <line className="blue-line" x1={-25} y1={-42.5} x2={-25} y2={42.5} />
      <line className="blue-line" x1={25} y1={-42.5} x2={25} y2={42.5} />
      <line className="goal-line" x1={-89} y1={-40} x2={-89} y2={40} />
      <line className="goal-line" x1={89} y1={-40} x2={89} y2={40} />
      <circle className="circle" cx={0} cy={0} r={15} />
      {circles.map(([x, y]) => (
        <circle key={`${String(x)}${String(y)}`} className="circle" cx={x} cy={y} r={15} />
      ))}
      <path className="crease" d="M -89 -6 A 6 6 0 0 1 -89 6 Z" />
      <path className="crease" d="M 89 -6 A 6 6 0 0 0 89 6 Z" />
      {shots.map((s, i) => (
        <circle
          key={i}
          className={`shot ${s.kind} ${s.teamId === g.home.teamId ? "home" : "away"}`}
          cx={s.x}
          cy={-s.y}
          r={s.kind === "goal" ? 2.6 : 1.7}
        >
          <title>
            {`${s.kind === "goal" ? "Goal" : s.kind === "shot" ? "Shot on goal" : "Missed shot"}, ${s.period} ${toi(s.time)}${s.shooter === null ? "" : `, ${s.shooter}`}`}
          </title>
        </circle>
      ))}
    </svg>
  );
}

function ShotMap({ g }: { g: GameDetail }) {
  if (g.shots.length === 0) return null;
  return (
    <Panel title="Shot map" tone="ink">
      <div className="panel-body shotmap">
        <div className="vs-head" aria-hidden="true">
          <span>← {code(g.away)}</span>
          <span>{code(g.home)} →</span>
        </div>
        <Rink shots={g.shots} g={g} />
        <ul className="cal-legend" aria-label="Legend">
          <li>
            <span className="dot goal" /> Goal
          </li>
          <li>
            <span className="dot shot" /> Shot on goal
          </li>
          <li>
            <span className="dot miss" /> Missed
          </li>
        </ul>
        <p className="muted small">
          Expected goals (xG) per game come from Natural Stat Trick game reports, which aren't
          loaded yet.
        </p>
      </div>
    </Panel>
  );
}

const SKATER_SORT: Record<string, (p: GameSkater) => number | null> = {
  goals: (p) => p.goals,
  assists: (p) => p.assists,
  points: (p) => p.points,
  plusMinus: (p) => p.plusMinus,
  shots: (p) => p.shots,
  pim: (p) => p.pim,
  hits: (p) => p.hits,
  blocks: (p) => p.blocks,
  faceoffPct: (p) => p.faceoffPct,
  toi: (p) => p.toi,
  shifts: (p) => p.shifts,
};

function Skaters({ side, rows, shifts }: { side: GameSide; rows: GameSkater[]; shifts: boolean }) {
  const { rows: sorted, header } = useSort(rows, SKATER_SORT);
  if (rows.length === 0) return null;
  return (
    <Panel title={`${code(side)} skaters`}>
      <TableScroll label={`${side.name} skaters`}>
        <table className="stats box">
          <thead>
            <tr>
              <th scope="col">Player</th>
              <th scope="col">
                <Abbr k="Pos" />
              </th>
              {header("goals", <Abbr k="G" />)}
              {header("assists", <Abbr k="A" />)}
              {header("points", <Abbr k="P" />)}
              {header("plusMinus", <Abbr k="+/-" />)}
              {header("shots", <Abbr k="S" />)}
              {header("pim", <Abbr k="PIM" />)}
              {header("hits", <Abbr k="HIT" />)}
              {header("blocks", <Abbr k="BLK" />)}
              {header("faceoffPct", <Abbr k="FO%" />)}
              {header("toi", <Abbr k="TOI" />)}
              {shifts && header("shifts", <Abbr k="SHF" />)}
            </tr>
          </thead>
          <tbody>
            {sorted.map((p) => (
              <tr key={p.playerId}>
                <th scope="row">
                  <a href={href(`players/${String(p.playerId)}`)}>{p.name}</a>
                </th>
                <td>{p.position ?? DASH}</td>
                <td>{p.goals}</td>
                <td>{p.assists}</td>
                <td className="em">{p.points}</td>
                <td>{plusMinus(p.plusMinus)}</td>
                <td>{p.shots}</td>
                <td>{p.pim}</td>
                <td>{count(p.hits)}</td>
                <td>{count(p.blocks)}</td>
                <td>{fractionPct(p.faceoffPct)}</td>
                <td>{toi(p.toi)}</td>
                {shifts && <td>{count(p.shifts)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroll>
    </Panel>
  );
}

function Goalies({ side, rows }: { side: GameSide; rows: GameGoalie[] }) {
  if (rows.length === 0) return null;
  return (
    <Panel title={`${code(side)} goalies`} tone="blue">
      <TableScroll label={`${side.name} goalies`}>
        <table className="stats box">
          <thead>
            <tr>
              <th scope="col">Goalie</th>
              <th scope="col">
                <Abbr k="Dec" />
              </th>
              <th scope="col">
                <Abbr k="SA" />
              </th>
              <th scope="col">
                <Abbr k="SV" />
              </th>
              <th scope="col">
                <Abbr k="GA" />
              </th>
              <th scope="col">
                <Abbr k="SV%" />
              </th>
              <th scope="col">
                <Abbr k="TOI" />
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.playerId}>
                <th scope="row">
                  <a href={href(`players/${String(p.playerId)}`)}>{p.name}</a>
                </th>
                <td>{p.decision ?? DASH}</td>
                <td>{p.shotsAgainst}</td>
                <td>{p.saves}</td>
                <td>{p.goalsAgainst}</td>
                <td className="em">{svPct(p.svPct)}</td>
                <td>{toi(p.toi)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroll>
    </Panel>
  );
}

function Missing({ g }: { g: GameDetail }) {
  if (g.home.score === null) {
    if (g.state === "PPD") return <p className="banner">This game was postponed.</p>;
    return (
      <p className="banner">
        Not played yet. Puck drop {startTime(g.startTimeUtc) ?? "time to be announced"} on{" "}
        {gameDate(g.date)}.
      </p>
    );
  }
  if (!g.loaded.boxscore && !g.loaded.plays)
    return (
      <p className="banner">
        The box score for this game hasn't loaded yet. The backfill is still working through the
        schedule, so check back later.
      </p>
    );
  if (!g.loaded.plays)
    return (
      <p className="banner">
        Play-by-play for this game isn't loaded, so scoring, penalties and the shot map are missing.
      </p>
    );
  return null;
}

export function GamePage({ gameId }: { gameId: string }) {
  const state = useApi<GameDetail>(`/games/${gameId}`);
  const g = state.data;
  usePageTitle(g === null ? "Game" : `${code(g.away)} at ${code(g.home)}, ${dateLabel(g.date)}`);
  return (
    <section>
      <header className="page-head">
        <p className="crumbs">
          {g === null ? (
            <a href={href("teams")}>Teams</a>
          ) : (
            <>
              <a
                href={href(`teams/${String(g.away.teamId)}`, {
                  season: String(g.seasonId),
                  month: g.date.slice(0, 7),
                })}
              >
                {g.away.name}
              </a>
              <a
                href={href(`teams/${String(g.home.teamId)}`, {
                  season: String(g.seasonId),
                  month: g.date.slice(0, 7),
                })}
              >
                {g.home.name}
              </a>
              <a href={href(`seasons/${String(g.seasonId)}`)}>{g.label} season</a>
            </>
          )}
        </p>
        <h2 className="visually-hidden">
          {g === null ? "Game" : `${g.away.name} at ${g.home.name}, ${gameDate(g.date)}`}
        </h2>
      </header>
      <Status state={state} what="game" />
      {g !== null && (
        <>
          <Scoreboard g={g} />
          <Missing g={g} />
          <div className="game-grid">
            <Periods g={g} />
            <TeamStats g={g} />
          </div>
          <div className="game-grid">
            <Scoring g={g} />
            <div className="game-col">
              <ShotMap g={g} />
              <Penalties g={g} />
            </div>
          </div>
          <Skaters side={g.away} rows={g.skaters.away} shifts={g.loaded.shifts} />
          <Goalies side={g.away} rows={g.goalies.away} />
          <Skaters side={g.home} rows={g.skaters.home} shifts={g.loaded.shifts} />
          <Goalies side={g.home} rows={g.goalies.home} />
          {g.loaded.shifts && <ShiftChart gameId={g.gameId} />}
        </>
      )}
    </section>
  );
}
