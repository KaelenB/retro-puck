import type { SeasonDetail, SeasonSummary } from "@retro-puck/api/views";
import { useApi } from "../data";
import { href } from "../router";
import { svPct, typeQuery, type GameType } from "./format";
import { GameTypeToggle } from "./GameTypeToggle";
import { Status } from "./Status";

export function SeasonList() {
  const state = useApi<SeasonSummary[]>("/seasons");
  return (
    <section>
      <h2>Seasons</h2>
      <Status state={state} what="seasons" />
      {state.data?.length === 0 && <p>No seasons loaded yet. Acquisition adds them as it runs.</p>}
      {state.data !== null && state.data.length > 0 && (
        <table className="stats">
          <thead>
            <tr>
              <th scope="col">Season</th>
              <th scope="col">Teams</th>
              <th scope="col">Games loaded</th>
            </tr>
          </thead>
          <tbody>
            {state.data.map((s) => (
              <tr key={s.seasonId}>
                <th scope="row">
                  <a href={href(`seasons/${String(s.seasonId)}`)}>{s.label}</a>
                </th>
                <td>{s.teams}</td>
                <td>
                  {s.gamesLoaded.toLocaleString()}
                  {s.gamesPerTeam !== null && s.teams > 0 && (
                    <> of {((s.gamesPerTeam * s.teams) / 2).toLocaleString()}</>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

export function SeasonPage({ seasonId, type }: { seasonId: string; type: GameType }) {
  const state = useApi<SeasonDetail>(`/seasons/${seasonId}${typeQuery(type)}`);
  const s = state.data;
  return (
    <section>
      <p className="crumbs">
        <a href={href("seasons")}>Seasons</a>
      </p>
      <h2>{s?.label ?? seasonId}</h2>
      <GameTypeToggle path={`seasons/${seasonId}`} type={type} />
      <Status state={state} what="season" />
      {s !== null && (
        <>
          <h3>Standings</h3>
          {s.standings.length === 0 ? (
            <p>No games loaded for this season yet.</p>
          ) : (
            <table className="stats">
              <thead>
                <tr>
                  <th scope="col">Team</th>
                  <th scope="col">GP</th>
                  <th scope="col">W</th>
                  <th scope="col">L</th>
                  <th scope="col">OTL</th>
                  {s.standings.some((r) => r.ties > 0) && <th scope="col">T</th>}
                  <th scope="col">PTS</th>
                  <th scope="col">GF</th>
                  <th scope="col">GA</th>
                  <th scope="col">DIFF</th>
                </tr>
              </thead>
              <tbody>
                {s.standings.map((r) => (
                  <tr key={r.teamId}>
                    <th scope="row">
                      <a
                        href={href(`teams/${String(r.teamId)}/${String(s.seasonId)}`, {
                          type: type === "playoffs" ? type : undefined,
                        })}
                      >
                        {r.name}
                      </a>
                    </th>
                    <td>{r.gp}</td>
                    <td>{r.wins}</td>
                    <td>{r.losses}</td>
                    <td>{r.otLosses}</td>
                    {s.standings.some((x) => x.ties > 0) && <td>{r.ties}</td>}
                    <td className="em">{r.points}</td>
                    <td>{r.goalsFor}</td>
                    <td>{r.goalsAgainst}</td>
                    <td>{r.goalsFor - r.goalsAgainst}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div className="leaders">
            <div>
              <h3>Points leaders</h3>
              <table className="stats">
                <thead>
                  <tr>
                    <th scope="col">Player</th>
                    <th scope="col">Team</th>
                    <th scope="col">GP</th>
                    <th scope="col">G</th>
                    <th scope="col">A</th>
                    <th scope="col">P</th>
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
            </div>
            <div>
              <h3>Goalie leaders</h3>
              <table className="stats">
                <thead>
                  <tr>
                    <th scope="col">Goalie</th>
                    <th scope="col">Team</th>
                    <th scope="col">GP</th>
                    <th scope="col">W</th>
                    <th scope="col">SV%</th>
                    <th scope="col">GAA</th>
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
                      <td>{g.gaa?.toFixed(2) ?? "–"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
