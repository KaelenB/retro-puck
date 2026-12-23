import type { PlayerPercentiles } from "@retro-puck/api/analytics-views";
import type { PlayerDetail, PlayerHit } from "@retro-puck/api/views";
import { useEffect, useState, type ReactNode } from "react";
import { PlayerPercentileTable, PlayerProfilePanel } from "../analytics/panels";
import { useApi } from "../data";
import { href } from "../router";
import {
  age,
  count,
  DASH,
  dateLabel,
  feetInches,
  num,
  pct,
  percent,
  perGame,
  plusMinus,
  pounds,
  seasonLabel,
  seasonSpan,
  svPct,
  toi,
  toiMinutes,
  typeQuery,
  type GameType,
} from "./format";
import { GameTypeToggle } from "./GameTypeToggle";
import { SeasonChart } from "./SeasonChart";
import { Status } from "./Status";
import { GameCalendar } from "../games/GameCalendar";
import { firstTeam } from "../images";
import { PlayerPhoto } from "../marks";
import { Columns, PageHead, Panel, StatLine, Switch, TableScroll, usePageTitle } from "../ui";

const SEARCH_DELAY_MS = 200;

export function PlayerSearch({ initial }: { initial: string }) {
  const [text, setText] = useState(initial);
  const [q, setQ] = useState(initial.trim());
  usePageTitle("Players");
  useEffect(() => {
    const timer = setTimeout(() => {
      const next = text.trim();
      setQ(next);
      // Keep the search in the URL so back returns to these results.
      window.history.replaceState(null, "", href("players", { q: next }));
    }, SEARCH_DELAY_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [text]);
  const state = useApi<PlayerHit[]>(q.length >= 2 ? `/players?q=${encodeURIComponent(q)}` : null);

  return (
    <section>
      <PageHead title="Players" />
      <label className="field search">
        Search players
        <input
          type="search"
          value={text}
          autoFocus
          placeholder="Name, e.g. McDavid"
          onChange={(e) => {
            setText(e.target.value);
          }}
        />
      </label>
      {q.length < 2 ? (
        <p className="muted">Type at least two letters.</p>
      ) : (
        <>
          <Status state={state} what="players" />
          {state.data?.length === 0 && <p>No players match “{q}”.</p>}
          {state.data !== null && state.data.length > 0 && (
            <ul className="hit-list">
              {state.data.map((p) => (
                <li key={p.playerId} className="card">
                  <PlayerPhoto
                    id={p.playerId}
                    name={p.name}
                    position={p.position}
                    seasonId={p.lastSeason}
                    team={firstTeam(p.teams)}
                    variant="thumb"
                  />
                  <div className="card-body">
                    <a className="card-title" href={href(`players/${String(p.playerId)}`)}>
                      {p.name}
                    </a>
                    <span className="card-meta">
                      {[p.teams, p.lastSeason === null ? null : seasonLabel(p.lastSeason)]
                        .filter((x) => x !== null)
                        .join(" · ")}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

type Skater = Extract<PlayerDetail, { kind: "skater" }>;
type Goalie = Extract<PlayerDetail, { kind: "goalie" }>;

function Bio({ p }: { p: PlayerDetail }) {
  const facts: [string, string | null][] = [
    ["Position", p.position],
    [p.kind === "goalie" ? "Catches" : "Shoots", p.shootsCatches],
    [
      "Born",
      p.birthDate === null ? null : `${dateLabel(p.birthDate)} (age ${String(age(p.birthDate))})`,
    ],
    ["Height", p.heightCm === null ? null : `${feetInches(p.heightCm)} · ${String(p.heightCm)} cm`],
    [
      "Weight",
      p.weightKg === null ? null : `${String(pounds(p.weightKg))} lb · ${String(p.weightKg)} kg`,
    ],
  ];
  return (
    <dl className="facts">
      {facts
        .filter((f): f is [string, string] => f[1] !== null)
        .map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
    </dl>
  );
}

const sum = <T,>(rows: T[], f: (r: T) => number) => rows.reduce((n, r) => n + f(r), 0);

/** Distinct team codes over the seasons on screen, in first-seen order. */
function allTeams(rows: { teams: string }[]): string[] {
  return [...new Set(rows.flatMap((r) => r.teams.split(", ")).filter((t) => t !== ""))];
}

function teamsCell(rows: { teams: string }[]): string {
  const teams = allTeams(rows);
  return teams.length <= 3 ? teams.join(", ") : `${String(teams.length)} teams`;
}

/** "HCG · 1983-84 to 1991-92 · 9 seasons" under the player's name. */
function Career({ p }: { p: PlayerDetail }) {
  const rows: { seasonId: number }[] = p.seasons;
  const span = seasonSpan(rows.map((r) => r.seasonId));
  if (span === null) return null;
  const last = latest(p).team;
  const count = `${String(rows.length)} ${rows.length === 1 ? "season" : "seasons"}`;
  return <p className="player-line">{[last, span, count].filter((x) => x !== null).join(" · ")}</p>;
}

/** Career ice time per game over the seasons that have ice time. */
function careerToiPerGame(rows: { gp: number; toi: number | null }[]): number | null {
  const timed = rows.filter((r) => r.toi !== null);
  const gp = sum(timed, (r) => r.gp);
  return gp > 0 ? sum(timed, (r) => r.toi ?? 0) / gp : null;
}

/** Career save percentage and goals-against average from the raw counts. */
function goalieRates(rows: Goalie["seasons"]): { svPct: number | null; gaa: number | null } {
  const shots = sum(rows, (r) => r.shotsAgainst);
  const timed = rows.filter((r) => r.toi !== null);
  const toiSeconds = sum(timed, (r) => r.toi ?? 0);
  return {
    svPct: shots > 0 ? sum(rows, (r) => r.saves) / shots : null,
    gaa: toiSeconds > 0 ? (sum(timed, (r) => r.goalsAgainst) * 3600) / toiSeconds : null,
  };
}

/** Career line from the season rows on screen (regular season or playoffs). */
function CareerTiles({ p }: { p: PlayerDetail }) {
  let tiles: [string, string][];
  if (p.kind === "skater") {
    const gp = sum(p.seasons, (s) => s.gp);
    const points = sum(p.seasons, (s) => s.points);
    tiles = [
      ["Games", count(gp)],
      ["Goals", count(sum(p.seasons, (s) => s.goals))],
      ["Assists", count(sum(p.seasons, (s) => s.assists))],
      ["Points / game", perGame(points, gp)],
      ["Points", count(points)],
    ];
  } else {
    const rates = goalieRates(p.seasons);
    tiles = [
      ["Games", count(sum(p.seasons, (s) => s.gp))],
      ["Shutouts", count(sum(p.seasons, (s) => s.shutouts))],
      ["Save %", svPct(rates.svPct)],
      ["GAA", num(rates.gaa, 2)],
      ["Wins", count(sum(p.seasons, (s) => s.wins))],
    ];
  }
  if (p.seasons.length === 0) return null;
  return (
    <StatLine
      label="Career totals"
      stats={tiles.map(([label, value], i) => ({
        label,
        value,
        feature: i === tiles.length - 1,
      }))}
    />
  );
}

/** Latest season row, for the NHL headshot URL (season and team). */
function latest(p: PlayerDetail): { seasonId: number | null; team: string | null } {
  const rows: { seasonId: number; teams: string }[] = p.seasons;
  const last = rows.reduce<(typeof rows)[number] | null>(
    (best, r) => (best === null || r.seasonId > best.seasonId ? r : best),
    null,
  );
  return { seasonId: last?.seasonId ?? null, team: firstTeam(last?.teams) };
}

/**
 * Career-high marker for a column: the best value over the seasons on screen. Rates only
 * count seasons with at least half the player's busiest season's games, so a three-game
 * call-up does not take the high.
 */
function bests<T extends { gp: number }>(
  rows: T[],
  columns: Record<string, { value: (r: T) => number | null; low?: boolean; rate?: boolean }>,
): (row: T, column: string) => boolean {
  const maxGp = Math.max(0, ...rows.map((r) => r.gp));
  const best = new Map<string, number>();
  if (rows.length > 1) {
    for (const [name, c] of Object.entries(columns)) {
      const values = rows
        .filter((r) => c.rate !== true || 2 * r.gp >= maxGp)
        .map(c.value)
        .filter((v): v is number => v !== null);
      if (values.length > 0)
        best.set(name, c.low === true ? Math.min(...values) : Math.max(...values));
    }
  }
  return (row, column) => {
    const c = columns[column];
    const b = best.get(column);
    if (c === undefined || b === undefined) return false;
    if (c.rate === true && 2 * row.gp < maxGp) return false;
    return c.value(row) === b && (b !== 0 || c.low === true);
  };
}

/** A stat cell, underlined in gold when it is the player's career high. */
function Cell({ best, em, children }: { best: boolean; em?: boolean; children: ReactNode }) {
  const cls = [em === true ? "em" : null, best ? "best" : null].filter((c) => c !== null);
  return (
    <td
      className={cls.length === 0 ? undefined : cls.join(" ")}
      title={best ? "Career high" : undefined}
    >
      {children}
    </td>
  );
}

function NoSeasons({ type }: { type: GameType }) {
  return (
    <p className="banner">
      No {type === "playoffs" ? "playoff" : "regular-season"} games are loaded for this player yet.
      Older seasons fill in as the history import runs.
    </p>
  );
}

const BEST_NOTE = "Gold underline: career high";

function SkaterChart({ p }: { p: Skater }) {
  const rows = p.seasons;
  if (rows.length < 2) return null;
  return (
    <Panel title="Points by season">
      <SeasonChart
        label="Goals and assists by season"
        series={[
          { name: "Goals", slot: 1 },
          { name: "Assists", slot: 2 },
        ]}
        bars={rows.map((s) => ({
          id: s.seasonId,
          label: s.label,
          values: [s.goals, s.assists],
          readout: `${s.label}: ${String(s.points)} points (${String(s.goals)} G, ${String(s.assists)} A) in ${String(s.gp)} games`,
        }))}
      />
    </Panel>
  );
}

function SkaterSeasons({ p }: { p: Skater }) {
  const rows = p.seasons;
  const isBest = bests(rows, {
    gp: { value: (s) => s.gp },
    goals: { value: (s) => s.goals },
    assists: { value: (s) => s.assists },
    points: { value: (s) => s.points },
    ppg: { value: (s) => (s.gp > 0 ? s.points / s.gp : null), rate: true },
    plusMinus: { value: (s) => s.plusMinus },
    ppGoals: { value: (s) => s.ppGoals },
    shots: { value: (s) => s.shots },
    adjPoints: { value: (s) => s.adjPoints },
  });
  const adjusted = rows.some((s) => s.adjPoints !== null);
  const gp = sum(rows, (s) => s.gp);
  const goals = sum(rows, (s) => s.goals);
  const shots = sum(rows, (s) => s.shots);
  const points = sum(rows, (s) => s.points);
  return (
    <TableScroll label="Season by season">
      <table className="stats">
        <thead>
          <tr>
            <th scope="col">Season</th>
            <th scope="col">Team</th>
            <th scope="col">GP</th>
            <th scope="col">G</th>
            <th scope="col">A</th>
            <th scope="col">P</th>
            <th scope="col">
              <abbr title="Points per game">P/GP</abbr>
            </th>
            {adjusted && (
              <th scope="col">
                <abbr title="Era-adjusted points: scaled to a season with 6 goals a game, so different eras compare fairly">
                  ADJ P
                </abbr>
              </th>
            )}
            <th scope="col">+/-</th>
            <th scope="col">PIM</th>
            <th scope="col">
              <abbr title="Power-play goals">PPG</abbr>
            </th>
            <th scope="col">S</th>
            <th scope="col">
              <abbr title="Shooting percentage">S%</abbr>
            </th>
            <th scope="col">
              <abbr title="Ice time per game">TOI/GP</abbr>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.seasonId}>
              <th scope="row">
                <a href={href(`seasons/${String(s.seasonId)}`)}>{s.label}</a>
              </th>
              <td>{s.teams}</td>
              <Cell best={isBest(s, "gp")}>{s.gp}</Cell>
              <Cell best={isBest(s, "goals")}>{s.goals}</Cell>
              <Cell best={isBest(s, "assists")}>{s.assists}</Cell>
              <Cell best={isBest(s, "points")} em>
                {s.points}
              </Cell>
              <Cell best={isBest(s, "ppg")}>{perGame(s.points, s.gp)}</Cell>
              {adjusted && <Cell best={isBest(s, "adjPoints")}>{count(s.adjPoints)}</Cell>}
              <Cell best={isBest(s, "plusMinus")}>{plusMinus(s.plusMinus)}</Cell>
              <td>{s.pim}</td>
              <Cell best={isBest(s, "ppGoals")}>{s.ppGoals}</Cell>
              <Cell best={isBest(s, "shots")}>{s.shots}</Cell>
              <td>{pct(s.goals, s.shots)}</td>
              <td>{toi(s.toiPerGame)}</td>
            </tr>
          ))}
        </tbody>
        {rows.length > 1 && (
          <tfoot>
            <tr>
              <th scope="row">Career</th>
              <td>{teamsCell(rows)}</td>
              <td>{gp}</td>
              <td>{goals}</td>
              <td>{sum(rows, (s) => s.assists)}</td>
              <td className="em">{points}</td>
              <td>{perGame(points, gp)}</td>
              {adjusted && (
                <td>
                  {rows.every((s) => s.adjPoints !== null)
                    ? count(sum(rows, (s) => s.adjPoints ?? 0))
                    : DASH}
                </td>
              )}
              <td>{plusMinus(sum(rows, (s) => s.plusMinus))}</td>
              <td>{sum(rows, (s) => s.pim)}</td>
              <td>{sum(rows, (s) => s.ppGoals)}</td>
              <td>{shots}</td>
              <td>{pct(goals, shots)}</td>
              <td>{toi(careerToiPerGame(rows))}</td>
            </tr>
          </tfoot>
        )}
      </table>
    </TableScroll>
  );
}

function SkaterNst({ rows }: { rows: Skater["nst"] }) {
  return (
    <TableScroll label="Natural Stat Trick">
      <table className="stats">
        <thead>
          <tr>
            <th scope="col">Season</th>
            <th scope="col">GP</th>
            <th scope="col">TOI</th>
            <th scope="col">CF%</th>
            <th scope="col">xGF%</th>
            <th scope="col">HDCF%</th>
            <th scope="col">GF%</th>
            <th scope="col">PDO</th>
            <th scope="col">OZS%</th>
            <th scope="col">ixG</th>
            <th scope="col">iCF</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={`${String(r.seasonId)}-${r.situation}`}>
              <th scope="row">{r.label}</th>
              <td>{count(r.gp)}</td>
              <td>{toiMinutes(r.toi)}</td>
              <td>{percent(r.cfPct)}</td>
              <td className="em">{percent(r.xgfPct)}</td>
              <td>{percent(r.hdcfPct)}</td>
              <td>{percent(r.gfPct)}</td>
              <td>{num(r.pdo, 3)}</td>
              <td>{percent(r.offZoneStartPct)}</td>
              <td>{num(r.ixg, 2)}</td>
              <td>{count(r.icf)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableScroll>
  );
}

function GoalieChart({ p }: { p: Goalie }) {
  const rows = p.seasons;
  if (rows.length < 2) return null;
  return (
    <Panel title="Wins by season">
      <SeasonChart
        label="Wins by season"
        series={[{ name: "Wins", slot: 1 }]}
        bars={rows.map((s) => ({
          id: s.seasonId,
          label: s.label,
          values: [s.wins],
          readout: `${s.label}: ${String(s.wins)} wins in ${String(s.gp)} games, ${svPct(s.svPct)} save %`,
        }))}
      />
    </Panel>
  );
}

function GoalieSeasons({ p }: { p: Goalie }) {
  const rows = p.seasons;
  const isBest = bests(rows, {
    gp: { value: (s) => s.gp },
    wins: { value: (s) => s.wins },
    shutouts: { value: (s) => s.shutouts },
    svPct: { value: (s) => s.svPct, rate: true },
    gaa: { value: (s) => s.gaa, rate: true, low: true },
  });
  const career = goalieRates(rows);
  return (
    <TableScroll label="Season by season">
      <table className="stats">
        <thead>
          <tr>
            <th scope="col">Season</th>
            <th scope="col">Team</th>
            <th scope="col">GP</th>
            <th scope="col">W</th>
            <th scope="col">L</th>
            <th scope="col">OTL</th>
            <th scope="col">SO</th>
            <th scope="col">
              <abbr title="Shots against">SA</abbr>
            </th>
            <th scope="col">SV%</th>
            <th scope="col">GAA</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.seasonId}>
              <th scope="row">
                <a href={href(`seasons/${String(s.seasonId)}`)}>{s.label}</a>
              </th>
              <td>{s.teams}</td>
              <Cell best={isBest(s, "gp")}>{s.gp}</Cell>
              <Cell best={isBest(s, "wins")}>{s.wins}</Cell>
              <td>{s.losses}</td>
              <td>{s.otLosses}</td>
              <Cell best={isBest(s, "shutouts")}>{s.shutouts}</Cell>
              <td>{s.shotsAgainst}</td>
              <Cell best={isBest(s, "svPct")} em>
                {svPct(s.svPct)}
              </Cell>
              <Cell best={isBest(s, "gaa")}>{num(s.gaa, 2)}</Cell>
            </tr>
          ))}
        </tbody>
        {rows.length > 1 && (
          <tfoot>
            <tr>
              <th scope="row">Career</th>
              <td>{teamsCell(rows)}</td>
              <td>{sum(rows, (s) => s.gp)}</td>
              <td>{sum(rows, (s) => s.wins)}</td>
              <td>{sum(rows, (s) => s.losses)}</td>
              <td>{sum(rows, (s) => s.otLosses)}</td>
              <td>{sum(rows, (s) => s.shutouts)}</td>
              <td>{sum(rows, (s) => s.shotsAgainst)}</td>
              <td className="em">{svPct(career.svPct)}</td>
              <td>{num(career.gaa, 2)}</td>
            </tr>
          </tfoot>
        )}
      </table>
    </TableScroll>
  );
}

function GoalieNst({ rows }: { rows: Goalie["nst"] }) {
  return (
    <TableScroll label="Natural Stat Trick">
      <table className="stats">
        <thead>
          <tr>
            <th scope="col">Season</th>
            <th scope="col">GP</th>
            <th scope="col">TOI</th>
            <th scope="col">SV%</th>
            <th scope="col">GSAA</th>
            <th scope="col">HDSV%</th>
            <th scope="col">xGA</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={`${String(r.seasonId)}-${r.situation}`}>
              <th scope="row">{r.label}</th>
              <td>{count(r.gp)}</td>
              <td>{toiMinutes(r.toi)}</td>
              <td>{svPct(r.svPct)}</td>
              <td className="em">{num(r.gsaa, 2)}</td>
              <td>{svPct(r.hdsvPct)}</td>
              <td>{num(r.xgAgainst, 2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableScroll>
  );
}

/** NST situations in the order they first appear, with a short label for the switch. */
function situations(rows: { situation: string }[]): string[] {
  return [...new Set(rows.map((r) => r.situation))];
}

const situationLabel = (s: string) => (s === "all" ? "NST all situations" : `NST ${s}`);

/**
 * Season-by-season box score, the Natural Stat Trick tables and percentiles in one panel, a switch
 * between them, so a player's career is one table on screen at a time.
 */
function CareerPanel({
  p,
  percentiles,
}: {
  p: PlayerDetail;
  percentiles: PlayerPercentiles | null;
}) {
  const sits = situations(p.nst);
  const hasBox = p.seasons.length > 0;
  const [view, setView] = useState(hasBox ? "box" : (sits[0] ?? "box"));
  const options: (readonly [string, string])[] = [
    ...(hasBox ? [["box", "Box score"] as const] : []),
    ...sits.map((s) => [s, situationLabel(s)] as const),
    ...(percentiles !== null && percentiles.seasons.length > 0
      ? [["percentiles", "Percentiles"] as const]
      : []),
  ];
  const shown = options.some(([key]) => key === view) ? view : (options[0]?.[0] ?? "box");
  const many = p.seasons.length > 1;
  let body: ReactNode;
  if (shown === "box")
    body = p.kind === "skater" ? <SkaterSeasons p={p} /> : <GoalieSeasons p={p} />;
  else if (shown === "percentiles" && percentiles !== null)
    body = <PlayerPercentileTable data={percentiles} />;
  else if (p.kind === "skater")
    body = <SkaterNst rows={p.nst.filter((r) => r.situation === shown)} />;
  else body = <GoalieNst rows={p.nst.filter((r) => r.situation === shown)} />;
  return (
    <Panel
      title="Season by season"
      note={
        shown === "box"
          ? many
            ? BEST_NOTE
            : undefined
          : shown === "percentiles"
            ? "Each season against its own peers"
            : "Natural Stat Trick"
      }
      tools={
        options.length > 1 && (
          <Switch label="Table" options={options} value={shown} onChange={setView} />
        )
      }
    >
      {body}
    </Panel>
  );
}

export function PlayerPage({ playerId, type }: { playerId: string; type: GameType }) {
  const state = useApi<PlayerDetail>(`/players/${playerId}${typeQuery(type)}`);
  const percentiles = useApi<PlayerPercentiles>(
    `/players/${playerId}/percentiles${typeQuery(type)}`,
  );
  const p = state.data;
  usePageTitle(p?.name ?? "Player");
  const chart =
    p === null ? null : p.kind === "skater" ? <SkaterChart p={p} /> : <GoalieChart p={p} />;
  return (
    <section>
      <PageHead
        title={p?.name ?? "Player"}
        crumbs={<a href={href("players")}>Players</a>}
        mark={
          p !== null && (
            <PlayerPhoto
              id={p.playerId}
              name={p.name}
              position={p.position}
              {...latest(p)}
              variant="card"
            />
          )
        }
        meta={
          p !== null && (
            <>
              <Career p={p} />
              <Bio p={p} />
            </>
          )
        }
        actions={<GameTypeToggle path={`players/${playerId}`} type={type} />}
      >
        {p !== null && <CareerTiles p={p} />}
      </PageHead>
      <Status state={state} what="player" />
      {p !== null && (
        <>
          {percentiles.data !== null && <PlayerProfilePanel data={percentiles.data} />}
          {chart === null ? (
            <GameCalendar kind="player" id={playerId} />
          ) : (
            <Columns>
              <GameCalendar kind="player" id={playerId} />
              {chart}
            </Columns>
          )}
          {p.seasons.length === 0 && <NoSeasons type={type} />}
          {(p.seasons.length > 0 || p.nst.length > 0) && (
            <CareerPanel p={p} percentiles={percentiles.data} />
          )}
        </>
      )}
    </section>
  );
}
