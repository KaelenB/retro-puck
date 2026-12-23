import type { Metric, Standings } from "@retro-puck/api/analytics-views";
import { useState, type ReactNode } from "react";
import { leaderValue } from "../stats/Leaders";
import { DASH } from "../stats/format";
import { Switch, TableScroll, useSort } from "../ui";
import { PercentileKey } from "./Profile";
import { bandClass, standingText } from "./percentile";
import "./analytics.css";

export interface HeatRow {
  id: string;
  head: ReactNode;
  /** Text cells before the metrics (team, position). */
  notes: string[];
  gp: number;
  /** Who the row is ranked among. */
  peers: string;
  metrics: Standings;
}

const VIEWS = [
  ["pct", "Percentile"],
  ["value", "Value"],
] as const;

/**
 * Metrics across, seasons or players down, each cell coloured by percentile. The switch swaps
 * the number between the percentile and the value; the colour stays.
 */
export function HeatTable({
  label,
  headLabel,
  noteLabels,
  metrics,
  rows,
  footnote,
}: {
  label: string;
  headLabel: string;
  noteLabels: string[];
  metrics: readonly Metric[];
  rows: HeatRow[];
  footnote: string;
}) {
  const [view, setView] = useState<"pct" | "value">("pct");
  const cols = metrics.filter((m) => rows.some((r) => r.metrics[m.key] !== undefined));
  const keys = Object.fromEntries([
    ["gp", (r: HeatRow) => r.gp],
    ...cols.map((m) => [
      m.key,
      // Percentile is "higher is better" for every metric, so one direction sorts them all.
      (r: HeatRow) => r.metrics[m.key]?.pct ?? null,
    ]),
  ]) as Record<string, (r: HeatRow) => number | null>;
  const { rows: sorted, header } = useSort(rows, keys);
  return (
    <>
      <TableScroll label={label}>
        <table className="stats heat">
          <thead>
            <tr>
              <th scope="col">{headLabel}</th>
              {noteLabels.map((n) => (
                <th key={n} scope="col">
                  {n}
                </th>
              ))}
              {header("gp", <abbr title="Games played">GP</abbr>)}
              {cols.map((m) =>
                header(
                  m.key,
                  <abbr key={m.key} title={`${m.label}: ${m.title}`}>
                    {m.abbr}
                  </abbr>,
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => (
              <tr key={r.id}>
                <th scope="row">{r.head}</th>
                {r.notes.map((n, i) => (
                  <td key={noteLabels[i] ?? i}>{n}</td>
                ))}
                <td>{r.gp}</td>
                {cols.map((m) => {
                  const s = r.metrics[m.key];
                  return (
                    <td
                      key={m.key}
                      className={`heat-cell ${bandClass(m, s)}`}
                      title={
                        s === undefined ? undefined : `${m.label}: ${standingText(m, s, r.peers)}`
                      }
                    >
                      {s === undefined
                        ? DASH
                        : view === "value"
                          ? leaderValue(m.format, s.value)
                          : (s.pct ?? DASH)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroll>
      <div className="heat-foot">
        <Switch label="Cells show" options={VIEWS} value={view} onChange={setView} />
        <PercentileKey />
        <p className="muted">{footnote}</p>
      </div>
    </>
  );
}
