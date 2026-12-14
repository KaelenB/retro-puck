import type { PlayerDetail, PlayerHit } from "@retro-puck/api/views";
import { useEffect, useState } from "react";
import { useApi } from "../data";
import { href } from "../router";
import { num, plusMinus, seasonLabel, svPct, toi, typeQuery, type GameType } from "./format";
import { GameTypeToggle } from "./GameTypeToggle";
import { Status } from "./Status";
import { GameCalendar } from "../games/GameCalendar";
import { firstTeam } from "../images";
import { PlayerPhoto } from "../marks";
import { Panel, TableScroll } from "../ui";

const SEARCH_DELAY_MS = 200;

export function PlayerSearch({ initial }: { initial: string }) {
  const [text, setText] = useState(initial);
  const [q, setQ] = useState(initial.trim());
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
      <header className="page-head">
        <h2>Players</h2>
      </header>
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

function Bio({ p }: { p: PlayerDetail }) {
  const facts: [string, string | null][] = [
    ["Position", p.position],
    [p.kind === "goalie" ? "Catches" : "Shoots", p.shootsCatches],
    ["Born", p.birthDate],
    ["Height", p.heightCm === null ? null : `${String(p.heightCm)} cm`],
    ["Weight", p.weightKg === null ? null : `${String(p.weightKg)} kg`],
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

/** Career line from the season rows on screen (regular season or playoffs). */
function Career({ p }: { p: PlayerDetail }) {
  const tiles: [string, number][] =
    p.kind === "skater"
      ? [
          ["Games", sum(p.seasons, (s) => s.gp)],
          ["Goals", sum(p.seasons, (s) => s.goals)],
          ["Assists", sum(p.seasons, (s) => s.assists)],
          ["Points", sum(p.seasons, (s) => s.points)],
        ]
      : [
          ["Games", sum(p.seasons, (s) => s.gp)],
          ["Wins", sum(p.seasons, (s) => s.wins)],
          ["Shutouts", sum(p.seasons, (s) => s.shutouts)],
        ];
  if (p.seasons.length === 0) return null;
  return (
    <dl className="tiles" aria-label="Career totals">
      {tiles.map(([k, v], i) => (
        <div key={k} className={i === tiles.length - 1 ? "tile feature" : "tile"}>
          <dt>{k}</dt>
          <dd>{v.toLocaleString()}</dd>
        </div>
      ))}
    </dl>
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

function SkaterTables({ p }: { p: Extract<PlayerDetail, { kind: "skater" }> }) {
  return (
    <>
      {p.seasons.length === 0 ? (
        <p>No games loaded for this player yet.</p>
      ) : (
        <Panel title="Season by season">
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
                  <th scope="col">+/-</th>
                  <th scope="col">PIM</th>
                  <th scope="col">PPG</th>
                  <th scope="col">S</th>
                  <th scope="col">TOI/GP</th>
                </tr>
              </thead>
              <tbody>
                {p.seasons.map((s) => (
                  <tr key={s.seasonId}>
                    <th scope="row">
                      <a href={href(`seasons/${String(s.seasonId)}`)}>{s.label}</a>
                    </th>
                    <td>{s.teams}</td>
                    <td>{s.gp}</td>
                    <td>{s.goals}</td>
                    <td>{s.assists}</td>
                    <td className="em">{s.points}</td>
                    <td>{plusMinus(s.plusMinus)}</td>
                    <td>{s.pim}</td>
                    <td>{s.ppGoals}</td>
                    <td>{s.shots}</td>
                    <td>{toi(s.toiPerGame)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </Panel>
      )}
      {p.nst.length > 0 && (
        <Panel title="Natural Stat Trick" tone="blue">
          <TableScroll label="Natural Stat Trick">
            <table className="stats">
              <thead>
                <tr>
                  <th scope="col">Season</th>
                  <th scope="col">Situation</th>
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
                {p.nst.map((r) => (
                  <tr key={`${String(r.seasonId)}-${r.situation}`}>
                    <th scope="row">{r.label}</th>
                    <td>{r.situation === "all" ? "All" : r.situation}</td>
                    <td>{num(r.gp)}</td>
                    <td>{num(r.toi, 0)}</td>
                    <td>{num(r.cfPct, 1)}</td>
                    <td className="em">{num(r.xgfPct, 1)}</td>
                    <td>{num(r.hdcfPct, 1)}</td>
                    <td>{num(r.gfPct, 1)}</td>
                    <td>{num(r.pdo, 3)}</td>
                    <td>{num(r.offZoneStartPct, 1)}</td>
                    <td>{num(r.ixg, 2)}</td>
                    <td>{num(r.icf)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </Panel>
      )}
    </>
  );
}

function GoalieTables({ p }: { p: Extract<PlayerDetail, { kind: "goalie" }> }) {
  return (
    <>
      {p.seasons.length === 0 ? (
        <p>No games loaded for this player yet.</p>
      ) : (
        <Panel title="Season by season">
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
                  <th scope="col">SV%</th>
                  <th scope="col">GAA</th>
                </tr>
              </thead>
              <tbody>
                {p.seasons.map((s) => (
                  <tr key={s.seasonId}>
                    <th scope="row">
                      <a href={href(`seasons/${String(s.seasonId)}`)}>{s.label}</a>
                    </th>
                    <td>{s.teams}</td>
                    <td>{s.gp}</td>
                    <td>{s.wins}</td>
                    <td>{s.losses}</td>
                    <td>{s.otLosses}</td>
                    <td>{s.shutouts}</td>
                    <td className="em">{svPct(s.svPct)}</td>
                    <td>{num(s.gaa, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </Panel>
      )}
      {p.nst.length > 0 && (
        <Panel title="Natural Stat Trick" tone="blue">
          <TableScroll label="Natural Stat Trick">
            <table className="stats">
              <thead>
                <tr>
                  <th scope="col">Season</th>
                  <th scope="col">Situation</th>
                  <th scope="col">GP</th>
                  <th scope="col">TOI</th>
                  <th scope="col">SV%</th>
                  <th scope="col">GSAA</th>
                  <th scope="col">HDSV%</th>
                  <th scope="col">xGA</th>
                </tr>
              </thead>
              <tbody>
                {p.nst.map((r) => (
                  <tr key={`${String(r.seasonId)}-${r.situation}`}>
                    <th scope="row">{r.label}</th>
                    <td>{r.situation === "all" ? "All" : r.situation}</td>
                    <td>{num(r.gp)}</td>
                    <td>{num(r.toi, 0)}</td>
                    <td>{num(r.svPct, 2)}</td>
                    <td className="em">{num(r.gsaa, 2)}</td>
                    <td>{num(r.hdsvPct, 2)}</td>
                    <td>{num(r.xgAgainst, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </Panel>
      )}
    </>
  );
}

export function PlayerPage({ playerId, type }: { playerId: string; type: GameType }) {
  const state = useApi<PlayerDetail>(`/players/${playerId}${typeQuery(type)}`);
  const p = state.data;
  return (
    <section>
      <header className="page-head">
        <p className="crumbs">
          <a href={href("players")}>Players</a>
        </p>
        {p === null ? (
          <h2>Player</h2>
        ) : (
          <div className="panel player-card">
            <PlayerPhoto
              id={p.playerId}
              name={p.name}
              position={p.position}
              {...latest(p)}
              variant="card"
            />
            <div className="page-head">
              <h2>{p.name}</h2>
              <Bio p={p} />
            </div>
            <Career p={p} />
          </div>
        )}
        <GameTypeToggle path={`players/${playerId}`} type={type} />
      </header>
      <Status state={state} what="player" />
      {p !== null && <GameCalendar kind="player" id={playerId} />}
      {p?.kind === "skater" && <SkaterTables p={p} />}
      {p?.kind === "goalie" && <GoalieTables p={p} />}
    </section>
  );
}
