import { useState, type CSSProperties, type ReactNode } from "react";
import "./gantt.css";

/** A bar on a row, in the chart's own units (seconds of a game, or game numbers). */
export interface GanttBar {
  start: number;
  end: number;
  /** Extra classes: a series colour, a ramp step. */
  className?: string;
  /** Sentence for the readout when the bar is hovered or tapped. */
  readout: string;
}

export interface GanttRow {
  id: number;
  /** The row header: usually a link to the player. */
  name: ReactNode;
  /** Short note after the name, such as a position. */
  meta?: string;
  bars: GanttBar[];
}

export interface GanttGroup {
  label: string;
  rows: GanttRow[];
}

/** Axis mark. `major` ticks get a full-height rule (period breaks, month starts). */
export interface GanttTick {
  at: number;
  label: string;
  major?: boolean;
}

/** An event on the axis (goal, penalty) with a hairline down the whole chart. */
export interface GanttMarker {
  at: number;
  className: string;
  readout: string;
}

const pct = (v: number, total: number) => `${((100 * v) / total).toFixed(3)}%`;

/**
 * Gantt chart in HTML: one row per player, bars along a shared axis. The name column stays
 * pinned while the plot scrolls sideways on phones. A readout above the plot shows the hovered
 * or tapped bar. The bars are decoration for screen readers: every chart has a table view.
 */
export function Gantt({
  label,
  total,
  groups,
  ticks,
  markers = [],
  legend,
  hint,
  minWidth,
}: {
  label: string;
  total: number;
  groups: GanttGroup[];
  ticks: GanttTick[];
  markers?: GanttMarker[];
  legend?: ReactNode;
  /** Readout text before anything is hovered. */
  hint: string;
  /** Narrowest plot, in rem, before it scrolls. */
  minWidth: number;
}) {
  const [active, setActive] = useState<{ key: string; readout: string } | null>(null);
  const show = (key: string, readout: string) => () => {
    setActive({ key, readout });
  };
  return (
    <figure className="gantt">
      <figcaption className="chart-head">
        <p className="chart-readout" aria-live="polite">
          {active === null ? <span className="muted">{hint}</span> : active.readout}
        </p>
        {legend}
      </figcaption>
      <div
        className="gantt-scroll table-scroll"
        role="region"
        aria-label={label}
        tabIndex={0}
        onPointerLeave={() => {
          setActive(null);
        }}
      >
        <div
          className="gantt-plot"
          style={{ "--gantt-min": `${String(minWidth)}rem` } as CSSProperties}
        >
          <div className="gantt-row gantt-axis" aria-hidden="true">
            <span className="gantt-name" />
            <div className="gantt-track">
              {ticks.map((t) => (
                <span
                  key={`${String(t.at)}-${t.label}`}
                  className={t.major === true ? "gantt-tick major" : "gantt-tick"}
                  style={{ left: pct(t.at, total) }}
                >
                  {t.label}
                </span>
              ))}
              {markers.map((m, i) => (
                <span
                  key={i}
                  className={`gantt-marker ${m.className}${active?.key === `m${String(i)}` ? " on" : ""}`}
                  style={{ left: pct(m.at, total) }}
                  onPointerEnter={show(`m${String(i)}`, m.readout)}
                  onClick={show(`m${String(i)}`, m.readout)}
                />
              ))}
            </div>
          </div>
          {groups.map((g) =>
            g.rows.length === 0 ? null : (
              <div key={g.label} className="gantt-group">
                <div className="gantt-row gantt-group-head">
                  <span className="gantt-name">{g.label}</span>
                  <div className="gantt-track" />
                </div>
                {g.rows.map((r) => (
                  <div key={r.id} className="gantt-row">
                    <span className="gantt-name">
                      {r.name}
                      {r.meta !== undefined && <small>{r.meta}</small>}
                    </span>
                    <div className="gantt-track" aria-hidden="true">
                      {r.bars.map((b, i) => {
                        const key = `${String(r.id)}:${String(i)}`;
                        return (
                          <span
                            key={i}
                            className={`gantt-bar${b.className === undefined ? "" : ` ${b.className}`}${active?.key === key ? " on" : ""}`}
                            style={{
                              left: pct(b.start, total),
                              width: pct(b.end - b.start, total),
                            }}
                            onPointerEnter={show(key, b.readout)}
                            onClick={show(key, b.readout)}
                          />
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ),
          )}
          <div className="gantt-rules" aria-hidden="true">
            {ticks
              .filter((t) => t.major === true)
              .map((t) => (
                <span
                  key={`t${String(t.at)}`}
                  className="rule"
                  style={{ left: pct(t.at, total) }}
                />
              ))}
            {markers.map((m, i) => (
              <span
                key={`m${String(i)}`}
                className={`rule ${m.className}`}
                style={{ left: pct(m.at, total) }}
              />
            ))}
          </div>
        </div>
      </div>
    </figure>
  );
}

/** A player's name for a row header. Phones show only the last name; the first stays for
 * screen readers. */
export function RowName({ name }: { name: string }) {
  const cut = name.indexOf(" ");
  if (cut < 0) return <>{name}</>;
  return (
    <>
      <span className="gantt-first">{name.slice(0, cut + 1)}</span>
      {name.slice(cut + 1)}
    </>
  );
}

/** "Table view" disclosure under a chart, holding the same numbers as a table. */
export function TableView({ children }: { children: ReactNode }) {
  return (
    <details className="gantt-table">
      <summary>Table view</summary>
      {children}
    </details>
  );
}
