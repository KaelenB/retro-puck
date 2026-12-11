import type { TeamDetail, TeamRoster, TeamSummary } from "@retro-puck/api/views";
import { useApi } from "../data";
import { href } from "../router";
import { plusMinus, seasonLabel, svPct, toi, typeQuery, type GameType } from "./format";
import { GameTypeToggle } from "./GameTypeToggle";
import { Status } from "./Status";

const typeArg = (type: GameType) => ({ type: type === "playoffs" ? type : undefined });

export function TeamList() {
  const state = useApi<TeamSummary[]>("/teams");
  return (
    <section>
      <h2>Teams</h2>
      <Status state={state} what="teams" />
      {state.data !== null && (
        <ul className="team-list">
          {state.data.map((t) => (
            <li key={t.teamId}>
              <a href={href(`teams/${String(t.teamId)}`)}>{t.name}</a>
              {t.firstSeason !== null && t.lastSeason !== null && (
                <span className="muted">
                  {" "}
                  {seasonLabel(t.firstSeason)} to {seasonLabel(t.lastSeason)}
                </span>
              )}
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
      <p className="crumbs">
        <a href={href("teams")}>Teams</a>
      </p>
      <h2>{t?.name ?? "Team"}</h2>
      <GameTypeToggle path={`teams/${teamId}`} type={type} />
      <Status state={state} what="team" />
      {t !== null &&
        (t.seasons.length === 0 ? (
          <p>No games loaded for this team yet.</p>
        ) : (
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
      <p className="crumbs">
        <a href={href(`teams/${teamId}`, typeArg(type))}>{r?.name ?? "Team"}</a>
        {" · "}
        <a href={href(`seasons/${seasonId}`, typeArg(type))}>{r?.label ?? seasonId} season</a>
      </p>
      <h2>
        {r?.name ?? "Team"} {r?.label ?? ""}
      </h2>
      <GameTypeToggle path={`teams/${teamId}/${seasonId}`} type={type} />
      <Status state={state} what="roster" />
      {r !== null && (
        <>
          {r.record !== null && (
            <p className="record">
              {r.record.wins}-{r.record.losses}-{r.record.otLosses}
              {r.record.ties > 0 && `-${String(r.record.ties)}`}, {r.record.points} points
            </p>
          )}
          <h3>Skaters</h3>
          {r.skaters.length === 0 ? (
            <p>No skater stats loaded.</p>
          ) : (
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
                    <td>{p.position ?? ""}</td>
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
          )}
          <h3>Goalies</h3>
          {r.goalies.length === 0 ? (
            <p>No goalie stats loaded.</p>
          ) : (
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
                    <td>{g.gaa?.toFixed(2) ?? "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  );
}
