import type { SeasonDetail, SeasonSummary } from "@retro-puck/api/views";
import { FIRST_ANALYTICS_SEASON, LeagueMap } from "../analytics/LeagueMap";
import { useApi } from "../data";
import { href } from "../router";
import { count, num, plusMinus, svPct, typeQuery, type GameType } from "./format";
import { GameTypeToggle } from "./GameTypeToggle";
import { LeadersPanel } from "./Leaders";
import { Status } from "./Status";
import { TeamMark } from "../marks";
import { Abbr, Columns, PageHead, Panel, Stack, TableScroll, usePageTitle } from "../ui";

export function SeasonList() {
  const state = useApi<SeasonSummary[]>("/seasons");
  usePageTitle("Seasons");
  return (
    <section>
      <PageHead title="Seasons" />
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
      <PageHead
        title={s?.label ?? seasonId}
        crumbs={<a href={href("seasons")}>Seasons</a>}
        meta={
          s !== null &&
          s.standings.length > 0 && (
            <p>
              {s.standings.length} teams ·{" "}
              <a href={href("standings", { season: seasonId })}>Division and wild-card standings</a>
            </p>
          )
        }
        actions={<GameTypeToggle path={`seasons/${seasonId}`} type={type} />}
      />
      <Status state={state} what="season" />
      {s !== null && (
        <Columns>
          {s.standings.length === 0 ? (
            <p>No games loaded for this season yet.</p>
          ) : (
            <Panel title="League table" note={type === "playoffs" ? "Playoff games" : undefined}>
              <TableScroll label="Standings">
                <table className="stats">
                  <thead>
                    <tr>
                      <th scope="col">Team</th>
                      <th scope="col">#</th>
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
                        <Abbr k="DIFF" />
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.standings.map((r, i) => (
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
                        <td className="muted">{i + 1}</td>
                        <td>{r.gp}</td>
                        <td>{r.wins}</td>
                        <td>{r.losses}</td>
                        <td>{r.otLosses}</td>
                        {s.standings.some((x) => x.ties > 0) && <td>{r.ties}</td>}
                        <td className="em">{r.points}</td>
                        <td title={`${String(r.goalsFor)} for, ${String(r.goalsAgainst)} against`}>
                          {plusMinus(r.goalsFor - r.goalsAgainst)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableScroll>
            </Panel>
          )}
          <Stack>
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
          </Stack>
        </Columns>
      )}
      {s !== null && s.standings.length > 0 && s.seasonId >= FIRST_ANALYTICS_SEASON && (
        <LeagueMap key={seasonId} seasonId={seasonId} type={type} />
      )}
      {s !== null && s.standings.length > 0 && (
        <LeadersPanel
          title="League leaders"
          note={type === "playoffs" ? "Playoff games" : undefined}
          scopes={["skaters", "goalies", "teams"]}
          season={seasonId}
          team={null}
          type={type}
        />
      )}
    </section>
  );
}
