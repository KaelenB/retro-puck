import { useEffect, useState, type ReactNode } from "react";

/**
 * The head of every page, on one row: an optional mark (logo, picture), then crumbs, title and
 * facts stacked, then the page's controls (season picker, game-type switch) on the right. On
 * phones the controls wrap under the title. See "Page head" in docs/design/README.md.
 */
export function PageHead({
  title,
  crumbs,
  mark,
  meta,
  actions,
  hideTitle = false,
  children,
}: {
  title: string;
  crumbs?: ReactNode;
  mark?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  /** Keep the title for screen readers only, when the page's first panel says it already. */
  hideTitle?: boolean;
  /** A second row under the head, for a view switch too wide to share the title row. */
  children?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div className="page-head-row">
        {mark}
        <div className="page-id">
          {crumbs !== undefined && <p className="crumbs">{crumbs}</p>}
          <h2 className={hideTitle ? "visually-hidden" : undefined}>{title}</h2>
          {meta !== undefined && <div className="page-meta">{meta}</div>}
        </div>
        {actions !== undefined && <div className="page-actions">{actions}</div>}
      </div>
      {children}
    </header>
  );
}

/**
 * Side-by-side columns on wide screens (from --rp-cols-min), one column on narrower ones.
 * `half` splits evenly; `main-side` gives the first column two thirds; `side-main` the second.
 */
export function Columns({
  layout = "half",
  className,
  children,
}: {
  layout?: "half" | "main-side" | "side-main";
  className?: string;
  children: ReactNode;
}) {
  const classes = ["cols", layout, className].filter((c) => c !== undefined).join(" ");
  return <div className={classes}>{children}</div>;
}

/** A column of panels with the page's gap between them, for use inside Columns. */
export function Stack({ children }: { children: ReactNode }) {
  return <div className="stack">{children}</div>;
}

/** A card with a banner title; see "Panel" in docs/design/README.md. */
export function Panel({
  title,
  note,
  tone,
  tools,
  className,
  children,
}: {
  title: string;
  note?: ReactNode;
  tone?: "blue" | "ink";
  /** A strip under the title for the panel's own view switch. */
  tools?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const classes = ["panel", tone, className].filter((c) => c !== undefined).join(" ");
  return (
    <section className={classes}>
      <h3 className="panel-title">
        {title}
        {note !== undefined && <small>{note}</small>}
      </h3>
      {tools !== undefined && <div className="panel-tools">{tools}</div>}
      {children}
    </section>
  );
}

/** One stat in a StatLine; `feature` inverts it to ink for the headline figure. */
export interface Stat {
  label: string;
  value: ReactNode;
  feature?: boolean;
}

/**
 * A row of joined stat cells (caption over number), the compact form of tiles for page heads:
 * "Record 32-35-8 | Points 78 | GF 242". Wraps on phones.
 */
export function StatLine({ label, stats }: { label: string; stats: Stat[] }) {
  return (
    <dl className="stat-line" aria-label={label}>
      {stats.map((s) => (
        <div key={s.label} className={s.feature === true ? "feature" : undefined}>
          <dt>{s.label}</dt>
          <dd>{s.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A segmented switch between views inside a page (not a link: the URL stays the same). */
export function Switch<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="toggle" role="group" aria-label={label}>
      {options.map(([key, text]) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          onClick={() => {
            onChange(key);
          }}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/** Horizontal scroll box for a wide table, focusable so keyboards can scroll it. */
export function TableScroll({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="table-scroll" role="region" aria-label={label} tabIndex={0}>
      {children}
    </div>
  );
}

/** Stamp colour picked from an id, so each team keeps the same tone. Not a team colour. */
export function tone(id: number): string {
  return `tone-${String(Math.abs(id) % 4)}`;
}

const ICONS = {
  seasons: (
    <path d="M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm3 7h2m4 0h2m-8 4h2m4 0h2" />
  ),
  standings: <path d="M4 20V13h5v7M9 20V6h6v14M15 20v-9h5v9M3 20h18" />,
  teams: (
    <path d="M8 3 4 5.5 2.5 10l3 1.2V21h13v-9.8l3-1.2L20 5.5 16 3c-.6 1.6-2.2 2.6-4 2.6S8.6 4.6 8 3Z" />
  ),
  players: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9c.6-3.9 3.4-6 7-6s6.4 2.1 7 6" />,
  coverage: <path d="M4 20V10m5.3 10V4m5.4 16v-7M20 20V8M3 20h18" />,
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3m0 14v3M4.9 4.9 7 7m10 10 2.1 2.1M2 12h3m14 0h3M4.9 19.1 7 17m10-10 2.1-2.1" />
    </>
  ),
  puck: (
    <>
      <ellipse cx="12" cy="9" rx="9" ry="4" />
      <path d="M3 9v5c0 2.2 4 4 9 4s9-1.8 9-4V9" />
    </>
  ),
} as const;

export function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {ICONS[name]}
    </svg>
  );
}

/** What each stat column abbreviation stands for, shown as a tooltip on the header. */
const GLOSSARY = {
  GP: "Games played",
  W: "Wins",
  L: "Losses",
  OTL: "Overtime and shootout losses",
  T: "Ties",
  PTS: "Points",
  GF: "Goals for",
  GA: "Goals against",
  DIFF: "Goal differential",
  Pos: "Position",
  G: "Goals",
  A: "Assists",
  P: "Points",
  "+/-": "Plus/minus",
  PIM: "Penalty minutes",
  S: "Shots on goal",
  "TOI/GP": "Ice time per game",
  TOI: "Time on ice",
  SO: "Shutouts",
  "SV%": "Save percentage",
  GAA: "Goals against average",
  HIT: "Hits",
  BLK: "Blocked shots",
  "FO%": "Faceoff win percentage",
  SHF: "Shifts",
  Avg: "Average shift length",
  Dec: "Decision",
  SA: "Shots against",
  SV: "Saves",
  Min: "Penalty minutes",
} as const;

export type Abbreviation = keyof typeof GLOSSARY;

/** A column abbreviation with its meaning as a tooltip: <Abbr k="GP" />. */
export function Abbr({ k }: { k: Abbreviation }) {
  return <abbr title={GLOSSARY[k]}>{k}</abbr>;
}

/** Sort key for a table column; null values sort last. */
export type SortKey<T> = (row: T) => number | null;

/**
 * Click-to-sort for a stats table. A header click sorts by that column, best first (highest,
 * or lowest for `ascending` columns such as GAA); a second click returns to the default order.
 */
export function useSort<T>(rows: T[], keys: Record<string, SortKey<T>>, ascending: string[] = []) {
  const [sort, setSort] = useState<string | null>(null);
  const key = sort === null ? undefined : keys[sort];
  const sorted =
    key === undefined
      ? rows
      : [...rows].sort((a, b) => {
          const x = key(a);
          const y = key(b);
          if (x === null || y === null) return x === null ? (y === null ? 0 : 1) : -1;
          return sort !== null && ascending.includes(sort) ? x - y : y - x;
        });
  const header = (k: string, label: ReactNode) => (
    <th
      key={k}
      scope="col"
      aria-sort={sort === k ? (ascending.includes(k) ? "ascending" : "descending") : "none"}
    >
      <button
        type="button"
        className="sort"
        onClick={() => {
          setSort(sort === k ? null : k);
        }}
      >
        {label}
      </button>
    </th>
  );
  return { rows: sorted, header };
}

/** Sets the browser tab title, "Harbor City Comets · retro-puck", so tabs and history entries
 * say which page they are. */
export function usePageTitle(title: string | null) {
  useEffect(() => {
    document.title = title === null || title === "" ? "retro-puck" : `${title} · retro-puck`;
  }, [title]);
}
