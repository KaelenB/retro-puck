/** Round tick values covering [min, max], about `n` of them: steps of 1, 2 or 5 x 10^k. */
export function niceTicks(min: number, max: number, n = 8): number[] {
  if (!(max > min)) return [min];
  const rough = (max - min) / n;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 5, 10].find((k) => k * pow >= rough) ?? 10) * pow;
  const out: number[] = [];
  for (let i = Math.ceil(min / step - 1e-9); i * step <= max + step * 1e-9; i++) {
    out.push(Number((i * step).toPrecision(12)));
  }
  return out;
}

export function median(values: readonly number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? (s[mid] ?? 0) : ((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2;
}

/** One axis of the map: value to 0-100 %, flipped when lower is better so good is far out. */
export interface Axis {
  at: (v: number) => number;
  ticks: number[];
  median: number;
}

const PAD = 0.06;

export function axisOf(values: readonly number[], flip: boolean): Axis {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pad = (hi - lo) * PAD || 1;
  const min = lo - pad;
  const max = hi + pad;
  const at = (v: number) => {
    const t = (100 * (v - min)) / (max - min);
    return flip ? 100 - t : t;
  };
  return { at, ticks: niceTicks(min, max), median: median(values) };
}
