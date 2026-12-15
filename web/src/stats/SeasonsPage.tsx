import type { SeasonDetail, SeasonSummary } from "@retro-puck/api/views";
import { useApi } from "../data";
import { href } from "../router";
import { count, num, plusMinus, svPct, typeQuery, type GameType } from "./format";
import { GameTypeToggle } from "./GameTypeToggle";
import { Status } from "./Status";
import { TeamMark } from "../marks";
import { Abbr, Panel, TableScroll, usePageTitle } from "../ui";

export function SeasonList() {
  const state = useApi<SeasonSummary[]>("/seasons");
  usePageTitle("Seasons");
  return (
    <section>
      <header className="page-head">
        <h2>Seasons</h2>
      </header>
      <Status state={state} what="seasons" />
      {state.data?.length === 0 && <p>No seasons loaded yet. Acquisition adds them as it runs.</p>}
      {state.data !== null && state.data.length > 0 && (
        <ul className="card-grid">
          {state.data.map((s) => {
            const scheduled =
              s.gamesPerTeam !== null && s.teams > 0 ? (s.gamesPerTeam * s.teams) / 2 : null;
            const pct =
              scheduled === null ? null : Math.min(100, (100 * s.gamesLoaded) / scheduled);
            return (
              <li key={s.seasonId} className="card">
                <div className="card-body">
                  <a className="card-title" href={href(`seasons/${String(s.seasonId)}`)}>
                    {s.label}
                  </a>
                  <span className="card-meta">
                    {s.teams} teams · {count(s.gamesLoaded)}
                    {scheduled !== null && <> of {count(scheduled)}</>} games
                  </span>
                  {pct !== null && (
                    <div className="meter" aria-hidden="true">
                      <span style={{ width: `${pct.toFixed(1)}%` }} />
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function SeasonPage({ seasonId, type }: { seasonId: string; type: GameType }) {
  const state = useApi<SeasonDetail>(`/seasons/${seasonId}${typeQuery(type)}`);
  const s = state.data;
  usePageTitle(`${s?.label ?? seasonId} season`);
  return (
    <section>
      <header className="page-head">
        <p className="crumbs">
          <a href={href("seasons")}>Seasons</a>
        </p>
        <h2>{s?.label ?? seasonId}</h2>
        <GameTypeToggle path={`seasons/${seasonId}`} type={type} />
      </header>
      <Status state={state} what="season" />
      {s !== null && (
        <>
          {s.standings.length === 0 ? (
            <p>No games loaded for this season yet.</p>
          ) : (
            <Panel title="Standings">
              <TableScroll label="Standings">
                <table className="stats">
                  <thead>
                    <tr>
                      <th scope="col">Team</th>
                      <th scope="col">
                        <Abbr k="GP" />
                      </th>
                      <th scope="col">
                        <Abbr k="W" />
                      </th>
                      <th scope="col">
                        <Abbr k="L" />
                      </th>
                      <th scope="col">
                        <Abbr k="OTL" />
                      </th>
                      {s.standings.some((r) => r.ties > 0) && (
                        <th scope="col">
                          <Abbr k="T" />
                        </th>
                      )}
                      <th scope="col">
                        <Abbr k="PTS" />
                      </th>
                      <th scope="col">
                        <Abbr k="GF" />
                      </th>
                      <th scope="col">
                        <Abbr k="GA" />
                      </th>
                      <th scope="col">
                        <Abbr k="DIFF" />
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.standings.map((r) => (
                      <tr key={r.teamId}>
                        <th scope="row">
                          <span className="with-mark">
                            <TeamMark id={r.teamId} abbrev={r.abbrev} name={r.name} size="sm" />
                            <a
                              href={href(`teams/${String(r.teamId)}/${String(s.seasonId)}`, {
                                type: type === "playoffs" ? type : undefined,
                              })}
                            >
                              {r.name}
                            </a>
                          </span>
                        </th>
                        <td>{r.gp}</td>
                        <td>{r.wins}</td>
                        <td>{r.losses}</td>
                        <td>{r.otLosses}</td>
                        {s.standings.some((x) => x.ties > 0) && <td>{r.ties}</td>}
                        <td className="em">{r.points}</td>
                        <td>{r.goalsFor}</td>
                        <td>{r.goalsAgainst}</td>
                        <td>{plusMinus(r.goalsFor - r.goalsAgainst)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableScroll>
            </Panel>
          )}
          <div className="panel-grid">
            <Panel title="Points leaders" tone="blue">
              <TableScroll label="Points leaders">
                <table className="stats">
                  <thead>
                    <tr>
                      <th scope="col">Player</th>
                      <th scope="col">Team</th>
                      <th scope="col">
                        <Abbr k="GP" />
                      </th>
                      <th scope="col">
                        <Abbr k="G" />
                      </th>
                      <th scope="col">
                        <Abbr k="A" />
                      </th>
                      <th scope="col">
                        <Abbr k="P" />
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.pointsLeaders.map((p) => (
                      <tr key={p.playerId}>
                        <th scope="row">
                          <a href={href(`players/${String(p.playerId)}`)}>{p.name}</a>
                        </th>
                        <td>{p.teams}</td>
                        <td>{p.gp}</td>
                        <td>{p.goals}</td>
                        <td>{p.assists}</td>
                        <td className="em">{p.points}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableScroll>
            </Panel>
            <Panel title="Goalie leaders" tone="blue">
              <TableScroll label="Goalie leaders">
                <table className="stats">
                  <thead>
                    <tr>
                      <th scope="col">Goalie</th>
                      <th scope="col">Team</th>
                      <th scope="col">
                        <Abbr k="GP" />
                      </th>
                      <th scope="col">
                        <Abbr k="W" />
                      </th>
                      <th scope="col">
                        <Abbr k="SV%" />
                      </th>
                      <th scope="col">
                        <Abbr k="GAA" />
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.goalieLeaders.map((g) => (
                      <tr key={g.playerId}>
                        <th scope="row">
                          <a href={href(`players/${String(g.playerId)}`)}>{g.name}</a>
                        </th>
                        <td>{g.teams}</td>
                        <td>{g.gp}</td>
                        <td>{g.wins}</td>
                        <td className="em">{svPct(g.svPct)}</td>
                        <td>{num(g.gaa, 2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableScroll>
            </Panel>
          </div>
        </>
      )}
    </section>
  );
}
