import { seasonLabel, percent } from "../stats/format";
import { bucket, DATASET_LABELS, type CoverageRow } from "./api";

interface Props {
  rows: CoverageRow[];
}

export function CoverageGrid({ rows }: Props) {
  const datasets = [...new Set(rows.map((r) => r.dataset))].sort();
  const seasons = [...new Set(rows.map((r) => r.seasonId))].sort((a, b) => b - a);
  const cell = new Map(rows.map((r) => [`${String(r.seasonId)}|${r.dataset}`, r]));

  return (
    <table className="coverage-grid">
      <thead>
        <tr>
          <th scope="col">Season</th>
          {datasets.map((d) => (
            <th scope="col" key={d}>
              {DATASET_LABELS[d] ?? d}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {seasons.map((s) => (
          <tr key={s}>
            <th scope="row">{seasonLabel(s)}</th>
            {datasets.map((d) => {
              const r = cell.get(`${String(s)}|${d}`);
              if (r === undefined) return <td key={d} className="cell empty" />;
              const available = r.expected - r.unavailable;
              const title =
                `${String(r.done)} done, ${String(r.missing)} missing, ` +
                `${String(r.failed)} failed, ${String(r.unavailable)} unavailable`;
              return (
                <td key={d} className={`cell ${bucket(r.pct, available)}`} title={title}>
                  {available === 0 ? "n/a" : percent(r.pct, { digits: 0, sign: true })}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
