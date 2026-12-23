import {
  METRIC_GROUPS,
  metricsOf,
  type AnalyticsTable,
  type PercentileSeason,
  type PlayerPercentiles,
} from "@retro-puck/api/analytics-views";
import { useState } from "react";
import { useApi } from "../data";
import { href } from "../router";
import { Status } from "../stats/Status";
import { DASH, typeQuery, type GameType } from "../stats/format";
import { Panel } from "../ui";
import { HeatTable } from "./HeatTable";
import { PEERS } from "./percentile";
import { Profile } from "./Profile";

const ranked = (s: PercentileSeason) => Object.values(s.metrics).some((x) => x.pct !== null);

const SAMPLE_NOTE =
  "Ranked among players with at least a quarter of the most ice time at the position; the rest show a dash.";

/** A player's percentile bars for one season, the latest ranked one unless picked. */
export function PlayerProfilePanel({ data }: { data: PlayerPercentiles }) {
  const [picked, setPicked] = useState<number | null>(null);
  const seasons = data.seasons.filter((s) => Object.keys(s.metrics).length > 0).reverse();
  const season = seasons.find((s) => s.seasonId === picked) ?? seasons.find(ranked);
  // Nothing to compare in any season: the career tables already show the plain numbers.
  if (season === undefined) return null;
  return (
    <Panel
      title="Percentile profile"
      tone="blue"
      note={`Among ${PEERS[data.group]}, ${season.label}`}
      tools={
        <label className="season-pick">
          <span className="visually-hidden">Profile season</span>
          <select
            value={season.seasonId}
            onChange={(e) => {
              setPicked(Number(e.target.value));
            }}
          >
            {seasons.map((s) => (
              <option key={s.seasonId} value={s.seasonId}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      }
    >
      {!ranked(season) && (
        <p className="panel-body muted">Too few games in {season.label} to rank.</p>
      )}
      <Profile
        groups={METRIC_GROUPS[data.scope]}
        standings={season.metrics}
        peers={PEERS[data.group]}
      />
    </Panel>
  );
}

/** Every season against its own peers, for the career panel. */
export function PlayerPercentileTable({ data }: { data: PlayerPercentiles }) {
  return (
    <HeatTable
      label="Percentiles by season"
      headLabel="Season"
      noteLabels={["Team"]}
      metrics={metricsOf(data.scope)}
      rows={data.seasons.map((s) => ({
        id: String(s.seasonId),
        head: <a href={href(`seasons/${String(s.seasonId)}`)}>{s.label}</a>,
        notes: [s.teams ?? DASH],
        gp: s.gp,
        peers: PEERS[data.group],
        metrics: s.metrics,
      }))}
      footnote={SAMPLE_NOTE}
    />
  );
}

/** A team's league ranks at 5v5 and on special teams. */
export function TeamProfilePanel({
  teamId,
  seasonId,
  type,
}: {
  teamId: string;
  seasonId: string;
  type: GameType;
}) {
  const state = useApi<AnalyticsTable>(`/analytics/teams/${seasonId}${typeQuery(type)}`);
  const t = state.data;
  const row = t?.rows.find((r) => String(r.id) === teamId);
  // Before 2007-08 there is no Natural Stat Trick data, so there is no panel either.
  if (state.error === null && t !== null && row === undefined) return null;
  return (
    <Panel
      title="Team profile"
      tone="blue"
      note={t === null ? undefined : `Rank of ${String(t.rows.length)} teams, ${t.label}`}
    >
      <Status state={state} what="team profile" />
      {row !== undefined && (
        <Profile groups={METRIC_GROUPS.teams} standings={row.metrics} peers="teams" badge="rank" />
      )}
    </Panel>
  );
}

/** One team's skaters and goalies, coloured by where each stands in the league. */
export function RosterPercentiles({
  teamId,
  seasonId,
  type,
}: {
  teamId: string;
  seasonId: string;
  type: GameType;
}) {
  const query = `?team=${teamId}${type === "playoffs" ? "&type=playoffs" : ""}`;
  const skaters = useApi<AnalyticsTable>(`/analytics/skaters/${seasonId}${query}`);
  const goalies = useApi<AnalyticsTable>(`/analytics/goalies/${seasonId}${query}`);
  return (
    <>
      {([skaters, goalies] as const).map((state, i) => {
        const scope = i === 0 ? "skaters" : "goalies";
        const rows = [...(state.data?.rows ?? [])].sort((a, b) => b.gp - a.gp);
        return (
          <div key={scope} className="roster-heat">
            <Status state={state} what={`${scope} percentiles`} />
            {state.data !== null && rows.length === 0 && (
              <p className="panel-body muted">No {scope} to compare yet.</p>
            )}
            {rows.length > 0 && (
              <HeatTable
                label={`${scope === "skaters" ? "Skater" : "Goalie"} percentiles`}
                headLabel={scope === "skaters" ? "Player" : "Goalie"}
                noteLabels={scope === "skaters" ? ["Pos"] : []}
                metrics={metricsOf(scope)}
                rows={rows.map((r) => ({
                  id: String(r.id),
                  head: <a href={href(`players/${String(r.id)}`)}>{r.name}</a>,
                  notes: scope === "skaters" ? [r.group ?? DASH] : [],
                  gp: r.gp,
                  peers: PEERS[r.group ?? "F"],
                  metrics: r.metrics,
                }))}
                footnote={
                  scope === "skaters"
                    ? "Forwards rank among forwards, defensemen among defensemen. Season totals include other teams."
                    : SAMPLE_NOTE
                }
              />
            )}
          </div>
        );
      })}
    </>
  );
}
