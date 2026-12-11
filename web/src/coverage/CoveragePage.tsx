import { useEffect, useState } from "react";
import { fetchCoverage, formatEta, type CoverageResponse } from "./api";
import { Controls } from "./Controls";
import { CoverageGrid } from "./CoverageGrid";
import "./coverage.css";

const REFRESH_MS = 60_000;

export function CoveragePage() {
  const [data, setData] = useState<CoverageResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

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

  if (error !== null && data === null) return <p role="alert">Couldn't load coverage: {error}</p>;
  if (data === null) return <p>Loading coverage…</p>;

  const { totals } = data;
  return (
    <section className="coverage">
      <h2>Data coverage</h2>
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
      <dl className="totals">
        <div>
          <dt>Complete</dt>
          <dd>{totals.pct.toFixed(1)}%</dd>
        </div>
        <div>
          <dt>Processed</dt>
          <dd>{totals.done.toLocaleString()}</dd>
        </div>
        <div>
          <dt>Missing</dt>
          <dd>{totals.missing.toLocaleString()}</dd>
        </div>
        <div>
          <dt>Failed</dt>
          <dd>{totals.failed.toLocaleString()}</dd>
        </div>
        <div>
          <dt>Not available</dt>
          <dd>{totals.unavailable.toLocaleString()}</dd>
        </div>
        <div>
          <dt>Estimated finish</dt>
          <dd>{formatEta(data.etaHours, data.paused)}</dd>
        </div>
      </dl>
      {data.rows.length === 0 ? (
        <p>The ledger is empty. Acquisition fills it as it discovers each season.</p>
      ) : (
        <CoverageGrid rows={data.rows} />
      )}
      {data.failures.length > 0 && (
        <details>
          <summary>{data.failures.length} failed units</summary>
          <ul>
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
