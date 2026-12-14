import { useState } from "react";

/** One stacked bar: a season with a value per series, bottom series first. */
export interface ChartBar {
  id: number;
  label: string;
  values: number[];
  /** Full sentence for the readout and the bar's accessible name. */
  readout: string;
}

export interface ChartSeries {
  name: string;
  /** Series slot, 1 or 2: picks the colour token (--rp-series-N). */
  slot: 1 | 2;
}

const total = (b: ChartBar) => b.values.reduce((n, v) => n + v, 0);

/** Round tick step near span/3: 1, 2 or 5 times a power of ten. */
export function tickStep(max: number): number {
  if (max <= 0) return 1;
  const rough = max / 3;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= rough) ?? 10 * pow;
  return Math.max(1, step);
}

/** Every nth season gets an axis label so they never collide. */
function labelEvery(count: number): number {
  return count <= 8 ? 1 : count <= 16 ? 2 : count <= 30 ? 4 : 5;
}

/** Short axis label for a season: "1987-88" becomes "87-88". */
const short = (label: string) => label.slice(2);

/**
 * Stacked season bars in HTML, so they stay crisp at any width. The readout above the plot
 * shows the hovered or focused season and falls back to the career-high season. Every value
 * is also in the season table, which is the chart's table view.
 */
export function SeasonChart({
  bars,
  series,
  label,
}: {
  bars: ChartBar[];
  series: ChartSeries[];
  label: string;
}) {
  const best = bars.reduce<ChartBar | null>(
    (b, r) => (b === null || total(r) > total(b) ? r : b),
    null,
  );
  const [active, setActive] = useState<number | null>(null);
  if (best === null) return null;
  const shown = bars.find((b) => b.id === active) ?? best;
  const step = tickStep(total(best));
  const top = Math.max(step, Math.ceil(total(best) / step) * step);
  const ticks = Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => i * step);
  const every = labelEvery(bars.length);

  return (
    <figure className="season-chart" aria-label={label}>
      <figcaption className="chart-head">
        <p className="chart-readout" aria-live="polite">
          {active === null && <span className="chart-flag">Career high</span>}
          {shown.readout}
        </p>
        {series.length > 1 && (
          <ul className="chart-legend">
            {series.map((s) => (
              <li key={s.name} className={`series-${String(s.slot)}`}>
                {s.name}
              </li>
            ))}
          </ul>
        )}
      </figcaption>
      <div
        className="chart-plot"
        onPointerLeave={() => {
          setActive(null);
        }}
      >
        <div className="chart-grid" aria-hidden="true">
          {ticks.map((t) => (
            <span key={t} style={{ bottom: `${String((100 * t) / top)}%` }}>
              {t}
            </span>
          ))}
        </div>
        <ol className="chart-bars">
          {bars.map((b, i) => (
            <li key={b.id} className={b.id === shown.id ? "on" : undefined}>
              <button
                type="button"
                aria-label={b.readout}
                aria-pressed={b.id === active}
                onPointerEnter={() => {
                  setActive(b.id);
                }}
                onFocus={() => {
                  setActive(b.id);
                }}
                onBlur={() => {
                  setActive(null);
                }}
                onClick={() => {
                  setActive(b.id);
                }}
              >
                <span
                  className="chart-stack"
                  style={{ height: `${String((100 * total(b)) / top)}%` }}
                >
                  {b.values.map((v, k) =>
                    v > 0 ? (
                      <span
                        key={series[k]?.name ?? k}
                        className={`series-${String(series[k]?.slot ?? 1)}`}
                        style={{ flexGrow: v }}
                      />
                    ) : null,
                  )}
                </span>
              </button>
              <span className="chart-x" aria-hidden="true">
                {(bars.length - 1 - i) % every === 0 ? short(b.label) : ""}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </figure>
  );
}
