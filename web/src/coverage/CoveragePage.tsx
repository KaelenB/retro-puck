import { useEffect, useState } from "react";
import { fetchCoverage, formatEta, type CoverageResponse } from "./api";
import { Controls } from "./Controls";
import { CoverageGrid } from "./CoverageGrid";
import "./coverage.css";
import { Panel, TableScroll, usePageTitle } from "../ui";
import { count, percent } from "../stats/format";

const REFRESH_MS = 60_000;

export function CoveragePage() {
  const [data, setData] = useState<CoverageResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  usePageTitle("Data coverage");

  useEffect(() => {
    const controller = new AbortController();
    const load = () => {
      fetchCoverage(controller.signal)
        .then((d) => {
          setData(d);
          setError(null);
        })
        .catch((e: unknown) => {
          if (!controller.signal.aborted) setError(e instanceof Error ? e.message : String(e));
        });
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [reload]);

  if (error !== null && data === null)
    return (
      <p className="banner error" role="alert">
        Couldn't load coverage: {error}
      </p>
    );
  if (data === null) return <p className="loading">Loading coverage…</p>;

  const { totals } = data;
  return (
    <section className="coverage">
      <header className="page-head">
        <h2>Data coverage</h2>
      </header>
      <Controls
        onChange={() => {
          setReload((n) => n + 1);
        }}
      />
      {data.nstOnHold && (
        <p className="banner" role="status">
          NST paused: key pending or rejected. NHL data keeps loading.
        </p>
      )}
      <dl className="tiles" aria-label="Totals">
        <div className="tile feature">
          <dt>Complete</dt>
          <dd>{percent(totals.pct, { sign: true })}</dd>
          <div className="meter" aria-hidden="true">
            <span style={{ width: `${Math.min(100, totals.pct).toFixed(1)}%` }} />
          </div>
        </div>
        <div className="tile">
          <dt>Processed</dt>
          <dd>{count(totals.done)}</dd>
        </div>
        <div className="tile">
          <dt>Missing</dt>
          <dd>{count(totals.missing)}</dd>
        </div>
        <div className="tile">
          <dt>Failed</dt>
          <dd>{count(totals.failed)}</dd>
        </div>
        <div className="tile">
          <dt>Not available</dt>
          <dd>{count(totals.unavailable)}</dd>
        </div>
        <div className="tile">
          <dt>Estimated finish</dt>
          <dd>{formatEta(data.etaHours, data.paused)}</dd>
        </div>
      </dl>
      {data.rows.length === 0 ? (
        <p>The ledger is empty. Acquisition fills it as it discovers each season.</p>
      ) : (
        <Panel title="By season" note="share of each dataset loaded">
          <TableScroll label="Coverage by season">
            <CoverageGrid rows={data.rows} />
          </TableScroll>
          <Legend />
        </Panel>
      )}
      {data.failures.length > 0 && (
        <details className="panel failures">
          <summary className="panel-title">
            {data.failures.length} failed {data.failures.length === 1 ? "unit" : "units"}
          </summary>
          <ul className="panel-body">
            {data.failures.map((f) => (
              <li key={`${f.dataset}|${f.key}`}>
                {f.dataset} {f.key}: {f.lastError ?? "unknown error"}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

const LEGEND = [
  ["b0", "0–24%"],
  ["b1", "25–49%"],
  ["b2", "50–74%"],
  ["b3", "75–99%"],
  ["b4", "complete"],
  ["na", "not available"],
] as const;

function Legend() {
  return (
    <ul className="legend" aria-label="Legend">
      {LEGEND.map(([b, label]) => (
        <li key={b}>
          <span className={`swatch ${b}`} aria-hidden="true" />
          {label}
        </li>
      ))}
    </ul>
  );
}
