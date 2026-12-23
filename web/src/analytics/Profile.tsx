import type { Metric, MetricGroup, Standings } from "@retro-puck/api/analytics-views";
import { useState } from "react";
import { leaderValue } from "../stats/Leaders";
import { bandClass, extremes, standingText } from "./percentile";
import "./analytics.css";

/** The colour key: weakest to best in five steps. */
export function PercentileKey() {
  return (
    <p className="pct-key">
      <span>Weakest</span>
      {[0, 1, 2, 3, 4].map((i) => (
        <i key={i} className={`pct-${String(i)}`} aria-hidden="true" />
      ))}
      <span>Best</span>
    </p>
  );
}

function MetricRow({
  metric,
  standings,
  peers,
  badge,
  onActive,
}: {
  metric: Metric;
  standings: Standings;
  peers: string;
  badge: "pct" | "rank";
  onActive: (m: Metric) => void;
}) {
  const s = standings[metric.key];
  if (s === undefined) return null;
  const shown = badge === "rank" ? s.rank : s.pct;
  const show = () => {
    onActive(metric);
  };
  return (
    <li>
      <button
        type="button"
        className={`pct-row ${bandClass(metric, s)}`}
        aria-label={`${metric.label}: ${standingText(metric, s, peers)}${s.pct === null ? "" : `, percentile ${String(s.pct)}`}`}
        onPointerEnter={show}
        onFocus={show}
        onClick={show}
      >
        <span className="pct-label">{metric.label}</span>
        <span className="pct-value">{leaderValue(metric.format, s.value)}</span>
        <span className="pct-track">
          {s.pct !== null && (
            <>
              <span className="pct-fill" style={{ width: `${String(s.pct)}%` }} />
              <span className="pct-badge" style={{ left: `${String(s.pct)}%` }}>
                {shown}
              </span>
            </>
          )}
        </span>
      </button>
    </li>
  );
}

/**
 * Percentile bars in groups, for a player against position peers (badge: percentile) or a team
 * against the league (badge: rank). Longer and redder is always better, also for metrics where a
 * low number is good; context metrics (ice time, zone starts) stay neutral. The line under the
 * bars explains the hovered, focused or tapped metric.
 */
export function Profile({
  groups,
  standings,
  peers,
  badge = "pct",
}: {
  groups: readonly MetricGroup[];
  standings: Standings;
  /** "forwards", "teams": who the rank is among. */
  peers: string;
  badge?: "pct" | "rank";
}) {
  const [active, setActive] = useState<Metric | null>(null);
  const shown = groups
    .map((g) => ({ ...g, metrics: g.metrics.filter((m) => standings[m.key] !== undefined) }))
    .filter((g) => g.metrics.length > 0);
  const { best, worst } = extremes(
    shown.flatMap((g) => g.metrics),
    standings,
  );
  const current = active === null ? undefined : standings[active.key];
  return (
    <div className="profile">
      {(best.length > 0 || worst.length > 0) && (
        <dl className="profile-summary">
          {best.length > 0 && (
            <div>
              <dt>Strengths</dt>
              <dd>{best.map((m) => m.label).join(", ")}</dd>
            </div>
          )}
          {worst.length > 0 && (
            <div>
              <dt>Weak spots</dt>
              <dd>{worst.map((m) => m.label).join(", ")}</dd>
            </div>
          )}
        </dl>
      )}
      <div className="profile-groups">
        {shown.map((g) => (
          <section key={g.name}>
            <h4>{g.name}</h4>
            <ul>
              {g.metrics.map((m) => (
                <MetricRow
                  key={m.key}
                  metric={m}
                  standings={standings}
                  peers={peers}
                  badge={badge}
                  onActive={setActive}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div className="profile-foot">
        <p className="chart-readout" aria-live="polite">
          {active === null || current === undefined
            ? "Point at or tap a bar to see what it measures."
            : `${active.label}: ${standingText(active, current, peers)}. ${active.title}.`}
        </p>
        <PercentileKey />
      </div>
    </div>
  );
}
