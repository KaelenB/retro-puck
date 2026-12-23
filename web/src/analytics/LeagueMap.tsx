import {
  METRIC_GROUPS,
  metricOf,
  type AnalyticsRow,
  type AnalyticsScope,
  type AnalyticsTable,
  type Metric,
} from "@retro-puck/api/analytics-views";
import { useMemo, useState, type PointerEvent } from "react";
import { useApi } from "../data";
import { TeamMark } from "../marks";
import { href } from "../router";
import { leaderValue } from "../stats/Leaders";
import { Status } from "../stats/Status";
import type { GameType } from "../stats/format";
import { Panel, Switch, TableScroll } from "../ui";
import { PEERS, standingText } from "./percentile";
import { axisOf } from "./scale";
import "./analytics.css";

/** Natural Stat Trick starts here; older seasons have no map. */
export const FIRST_ANALYTICS_SEASON = 20072008;

type Who = "teams" | "F" | "D" | "goalies";

const WHO: readonly (readonly [Who, string])[] = [
  ["teams", "Teams"],
  ["F", "Forwards"],
  ["D", "Defense"],
  ["goalies", "Goalies"],
];

const scopeOf = (who: Who): AnalyticsScope => (who === "F" || who === "D" ? "skaters" : who);
const peersOf = (who: Who) =>
  who === "teams" ? "teams" : who === "goalies" ? PEERS.G : PEERS[who];

const START: Record<AnalyticsScope, readonly [string, string]> = {
  teams: ["xgf_60", "xga_60"],
  skaters: ["ixg_60", "goals_60"],
  goalies: ["xga_60", "gsax_60"],
};

/** A pointer this close to a dot picks it, in pixels. */
const REACH = 28;

interface Dot {
  row: AnalyticsRow;
  x: number;
  y: number;
}

function AxisPick({
  label,
  scope,
  value,
  onChange,
}: {
  label: string;
  scope: AnalyticsScope;
  value: string;
  onChange: (key: string) => void;
}) {
  return (
    <label className="season-pick map-pick">
      <span>{label}</span>
      <select
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
        }}
      >
        {METRIC_GROUPS[scope].map((g) => (
          <optgroup key={g.name} label={g.name}>
            {g.metrics.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

/**
 * Every team or player of a season on two metrics. Axes flip when lower is better, so up and to
 * the right is always good, and dashed lines mark the medians. The nearest dot answers the
 * pointer; the table under the plot holds the same numbers.
 */
export function LeagueMap({
  seasonId,
  type,
  team = null,
}: {
  seasonId: string;
  type: GameType;
  /** Highlights this team, or its players. */
  team?: string | null;
}) {
  const [who, setWho] = useState<Who>("teams");
  const scope = scopeOf(who);
  const [axes, setAxes] = useState(START);
  const [xKey, yKey] = axes[scope];
  const typeArg = type === "playoffs" ? "&type=playoffs" : "";
  const state = useApi<AnalyticsTable>(
    `/analytics/${scope}/${seasonId}?metrics=${[...new Set([xKey, yKey])].join(",")}${typeArg}`,
  );
  // On a team page the players of that team stand out; the league list has no team ids.
  const mine = useApi<AnalyticsTable>(
    team === null || scope === "teams"
      ? null
      : `/analytics/${scope}/${seasonId}?team=${team}&metrics=${xKey}${typeArg}`,
  );
  const xm = metricOf(scope, xKey);
  const ym = metricOf(scope, yKey);
  const rows = useMemo(
    () =>
      (state.data?.rows ?? []).filter(
        (r) =>
          (who === "teams" || who === "goalies" || r.group === who) &&
          // Teams always qualify; players without a sample would stretch the axes.
          [xKey, yKey].every((k) => {
            const s = r.metrics[k];
            return s !== undefined && (scope === "teams" || s.pct !== null);
          }),
      ),
    [state.data, who, scope, xKey, yKey],
  );
  const own = new Set(
    scope === "teams"
      ? team === null
        ? []
        : [Number(team)]
      : (mine.data?.rows ?? []).map((r) => r.id),
  );
  const setAxis = (i: 0 | 1) => (key: string) => {
    setAxes((a) => ({ ...a, [scope]: i === 0 ? [key, a[scope][1]] : [a[scope][0], key] }));
  };
  if (xm === undefined || ym === undefined) return null;
  return (
    <Panel
      title="League map"
      note={state.data === null ? undefined : `${String(rows.length)} ${peersOf(who)}`}
      tools={
        <>
          <Switch label="Who" options={WHO} value={who} onChange={setWho} />
          <AxisPick label="Up" scope={scope} value={yKey} onChange={setAxis(1)} />
          <AxisPick label="Across" scope={scope} value={xKey} onChange={setAxis(0)} />
        </>
      }
    >
      <Status state={state} what="league map" />
      {state.data !== null && rows.length < 2 && (
        <p className="panel-body muted">
          No advanced stats for this view. They start in 2007-08 and fill in as seasons load.
        </p>
      )}
      {rows.length >= 2 && (
        <Plot
          key={`${who}-${xKey}-${yKey}`}
          rows={rows}
          xm={xm}
          ym={ym}
          teams={scope === "teams"}
          peers={peersOf(who)}
          own={own}
          link={(r) =>
            href(
              scope === "teams" ? `teams/${String(r.id)}/${seasonId}` : `players/${String(r.id)}`,
              { type: type === "playoffs" ? type : undefined },
            )
          }
        />
      )}
    </Panel>
  );
}

function Plot({
  rows,
  xm,
  ym,
  teams,
  peers,
  own,
  link,
}: {
  rows: AnalyticsRow[];
  xm: Metric;
  ym: Metric;
  teams: boolean;
  peers: string;
  own: ReadonlySet<number>;
  link: (r: AnalyticsRow) => string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const value = (r: AnalyticsRow, m: Metric) => r.metrics[m.key]?.value ?? 0;
  const x = axisOf(
    rows.map((r) => value(r, xm)),
    xm.ascending === true,
  );
  const y = axisOf(
    rows.map((r) => value(r, ym)),
    ym.ascending === true,
  );
  const dots: Dot[] = rows.map((row) => ({
    row,
    x: x.at(value(row, xm)),
    y: y.at(value(row, ym)),
  }));
  const score = (r: AnalyticsRow) => (r.metrics[xm.key]?.pct ?? 0) + (r.metrics[ym.key]?.pct ?? 0);
  const sorted = [...rows].sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
  const judged = xm.neutral !== true && ym.neutral !== true;
  const shown = dots.find((d) => d.row.id === active);

  const nearest = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    let best: { id: number; d: number } | null = null;
    for (const p of dots) {
      const dx = (p.x / 100) * box.width - (e.clientX - box.left);
      const dy = (1 - p.y / 100) * box.height - (e.clientY - box.top);
      const d = Math.hypot(dx, dy);
      if (d <= REACH && (best === null || d < best.d)) best = { id: p.row.id, d };
    }
    // Keep the last pick when the pointer is over empty paper, so its link can be reached.
    if (best !== null) setActive(best.id);
  };

  return (
    <figure className="map" aria-label={`${ym.label} against ${xm.label}`}>
      <figcaption className="map-readout" aria-live="polite">
        {shown === undefined ? (
          <span>Point at or tap a {teams ? "team" : "dot"} to read it.</span>
        ) : (
          <>
            <a href={link(shown.row)}>{shown.row.name}</a>
            {!teams && shown.row.teams !== null && <small> {shown.row.teams}</small>}
            {[ym, xm].map((m) => {
              const s = shown.row.metrics[m.key];
              return s === undefined ? null : (
                <span key={m.key}>
                  <b>{m.abbr}</b> {standingText(m, s, peers)}
                </span>
              );
            })}
          </>
        )}
      </figcaption>
      <div className="map-frame">
        <p className="map-y-title">
          {ym.label}
          {ym.ascending === true && " (lower is up)"}
        </p>
        <div
          className="map-plot"
          aria-hidden="true"
          onPointerMove={nearest}
          onPointerDown={nearest}
        >
          {x.ticks.map((t) => (
            <span
              key={`x${String(t)}`}
              className="map-tick x"
              style={{ left: `${String(x.at(t))}%` }}
            >
              <i>{leaderValue(xm.format, t)}</i>
            </span>
          ))}
          {y.ticks.map((t) => (
            <span
              key={`y${String(t)}`}
              className="map-tick y"
              style={{ bottom: `${String(y.at(t))}%` }}
            >
              <i>{leaderValue(ym.format, t)}</i>
            </span>
          ))}
          <span className="map-median x" style={{ left: `${String(x.at(x.median))}%` }}>
            <i>median {leaderValue(xm.format, x.median)}</i>
          </span>
          <span className="map-median y" style={{ bottom: `${String(y.at(y.median))}%` }}>
            <i>median {leaderValue(ym.format, y.median)}</i>
          </span>
          {judged && (
            <>
              <span className="map-corner best">Better at both</span>
              <span className="map-corner worst">Worse at both</span>
            </>
          )}
          {dots.map((d) => {
            const cls = [
              "map-dot",
              teams ? "team" : "player",
              own.has(d.row.id) ? "own" : null,
              d.row.id === active ? "on" : null,
            ]
              .filter((c) => c !== null)
              .join(" ");
            return (
              <span
                key={d.row.id}
                className={cls}
                style={{ left: `${String(d.x)}%`, bottom: `${String(d.y)}%` }}
              >
                {teams && (
                  <TeamMark id={d.row.id} abbrev={d.row.teams} name={d.row.name} size="sm" />
                )}
              </span>
            );
          })}
        </div>
        <p className="map-x-title">
          {xm.label}
          {xm.ascending === true && " (lower is right)"}
        </p>
      </div>
      <details className="map-table">
        <summary>Table view</summary>
        <TableScroll label={`${ym.label} and ${xm.label}`}>
          <table className="stats">
            <thead>
              <tr>
                <th scope="col">{teams ? "Team" : "Player"}</th>
                {[ym, xm].map((m) => (
                  <th key={m.key} scope="col">
                    <abbr title={m.title}>{m.abbr}</abbr>
                  </th>
                ))}
                {[ym, xm].map((m) => (
                  <th key={m.key} scope="col">
                    {m.abbr} rank
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => (
                <tr key={r.id}>
                  <th scope="row">
                    <a href={link(r)}>{r.name}</a>
                  </th>
                  {[ym, xm].map((m) => (
                    <td key={m.key}>{leaderValue(m.format, r.metrics[m.key]?.value)}</td>
                  ))}
                  {[ym, xm].map((m) => (
                    <td key={m.key}>{r.metrics[m.key]?.rank}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      </details>
    </figure>
  );
}
