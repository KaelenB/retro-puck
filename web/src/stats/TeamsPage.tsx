import type { TeamDetail, TeamRoster, TeamSummary } from "@retro-puck/api/views";
import { useApi } from "../data";
import { href } from "../router";
import { DASH, num, plusMinus, seasonLabel, svPct, toi, typeQuery, type GameType } from "./format";
import { GameTypeToggle } from "./GameTypeToggle";
import { Status } from "./Status";
import { GameCalendar } from "../games/GameCalendar";
import { TeamMark } from "../marks";
import { Panel, TableScroll } from "../ui";

const typeArg = (type: GameType) => ({ type: type === "playoffs" ? type : undefined });

export function TeamList() {
  const state = useApi<TeamSummary[]>("/teams");
  return (
    <section>
      <header className="page-head">
        <h2>Teams</h2>
      </header>
      <Status state={state} what="teams" />
      {state.data !== null && (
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
                    <th scope="col">GP</th>
                    <th scope="col">W</th>
                    <th scope="col">L</th>
                    <th scope="col">OTL</th>
                    <th scope="col">T</th>
                    <th scope="col">PTS</th>
                    <th scope="col">GF</th>
                    <th scope="col">GA</th>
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
                      <td>{s.ties}</td>
                      <td className="em">{s.points}</td>
                      <td>{s.goalsFor}</td>
                      <td>{s.goalsAgainst}</td>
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
            <Panel title="Skaters">
              <TableScroll label="Skaters">
                <table className="stats">
                  <thead>
                    <tr>
                      <th scope="col">Player</th>
                      <th scope="col">Pos</th>
                      <th scope="col">GP</th>
                      <th scope="col">G</th>
                      <th scope="col">A</th>
                      <th scope="col">P</th>
                      <th scope="col">+/-</th>
                      <th scope="col">PIM</th>
                      <th scope="col">S</th>
                      <th scope="col">TOI/GP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.skaters.map((p) => (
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
          )}
          {r.goalies.length === 0 ? (
            <p>No goalie stats loaded.</p>
          ) : (
            <Panel title="Goalies" tone="blue">
              <TableScroll label="Goalies">
                <table className="stats">
                  <thead>
                    <tr>
                      <th scope="col">Goalie</th>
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
                    {r.goalies.map((g) => (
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
          )}
        </>
      )}
    </section>
  );
}
