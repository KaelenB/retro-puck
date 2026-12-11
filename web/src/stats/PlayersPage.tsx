import type { PlayerDetail, PlayerHit } from "@retro-puck/api/views";
import { useEffect, useState } from "react";
import { useApi } from "../data";
import { href } from "../router";
import { num, plusMinus, seasonLabel, svPct, toi, typeQuery, type GameType } from "./format";
import { GameTypeToggle } from "./GameTypeToggle";
import { Status } from "./Status";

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
      <h2>Players</h2>
      <label className="search">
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
            <ul className="hits">
              {state.data.map((p) => (
                <li key={p.playerId}>
                  <a href={href(`players/${String(p.playerId)}`)}>{p.name}</a>
                  <span className="muted">
                    {" "}
                    {[p.position, p.teams, p.lastSeason === null ? null : seasonLabel(p.lastSeason)]
                      .filter((x) => x !== null)
                      .join(" · ")}
                  </span>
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
  const facts = [
    p.position,
    p.shootsCatches === null
      ? null
      : `${p.kind === "goalie" ? "Catches" : "Shoots"} ${p.shootsCatches}`,
    p.birthDate === null ? null : `Born ${p.birthDate}`,
    p.heightCm === null ? null : `${String(p.heightCm)} cm`,
    p.weightKg === null ? null : `${String(p.weightKg)} kg`,
  ].filter((x) => x !== null);
  return <p className="bio">{facts.join(" · ")}</p>;
}

function SkaterTables({ p }: { p: Extract<PlayerDetail, { kind: "skater" }> }) {
  return (
    <>
      <h3>Season by season</h3>
      {p.seasons.length === 0 ? (
        <p>No games loaded for this player yet.</p>
      ) : (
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
      )}
      {p.nst.length > 0 && (
        <>
          <h3>Natural Stat Trick</h3>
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
        </>
      )}
    </>
  );
}

function GoalieTables({ p }: { p: Extract<PlayerDetail, { kind: "goalie" }> }) {
  return (
    <>
      <h3>Season by season</h3>
      {p.seasons.length === 0 ? (
        <p>No games loaded for this player yet.</p>
      ) : (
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
      )}
      {p.nst.length > 0 && (
        <>
          <h3>Natural Stat Trick</h3>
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
        </>
      )}
    </>
  );
}

export function PlayerPage({ playerId, type }: { playerId: string; type: GameType }) {
  const state = useApi<PlayerDetail>(`/players/${playerId}${typeQuery(type)}`);
  const p = state.data;
  return (
    <section>
      <p className="crumbs">
        <a href={href("players")}>Players</a>
      </p>
      <h2>{p?.name ?? "Player"}</h2>
      {p !== null && <Bio p={p} />}
      <GameTypeToggle path={`players/${playerId}`} type={type} />
      <Status state={state} what="player" />
      {p?.kind === "skater" && <SkaterTables p={p} />}
      {p?.kind === "goalie" && <GoalieTables p={p} />}
    </section>
  );
}
