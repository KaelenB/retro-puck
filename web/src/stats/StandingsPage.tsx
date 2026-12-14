import type {
  Clinch,
  PlayoffConference,
  PlayoffSeed,
  Ranked,
  StandingsGroup,
  StandingsResponse,
  StandingsTeam,
  TiebreakKey,
  WinLoss,
} from "@retro-puck/api/views";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useApi } from "../data";
import { TeamMark } from "../marks";
import { href } from "../router";
import { Panel, TableScroll } from "../ui";
import { plusMinus } from "./format";
import { Status } from "./Status";
import "./standings.css";

export const VIEWS = [
  ["wildcard", "Wild card"],
  ["division", "Division"],
  ["conference", "Conference"],
  ["league", "League"],
  ["playoffs", "Playoffs"],
  ["splits", "Splits"],
] as const;

export type StandingsView = (typeof VIEWS)[number][0];

export function viewOf(query: URLSearchParams): StandingsView {
  const v = query.get("view");
  return VIEWS.find(([key]) => key === v)?.[0] ?? "wildcard";
}

const TIEBREAK: Record<TiebreakKey, [string, string]> = {
  points: ["", "points"],
  gp: ["GP", "fewer games played"],
  rw: ["RW", "more regulation wins"],
  row: ["ROW", "more regulation and overtime wins"],
  wins: ["W", "more wins"],
  h2h: ["H2H", "head-to-head points"],
  diff: ["DIFF", "goal differential"],
  gf: ["GF", "goals for"],
  name: ["=", "still tied after every step (listed by name)"],
};

const CLINCH: Record<Clinch, string> = {
  p: "Presidents' Trophy",
  z: "Clinched conference",
  y: "Clinched division",
  x: "Clinched playoff spot",
  e: "Eliminated",
};

type Lookup = Map<number, StandingsTeam>;

function record(r: WinLoss, ties: boolean): string {
  const parts = [r.wins, r.losses, r.otLosses];
  if (ties) parts.push(r.ties);
  return parts.join("-");
}

function pct(v: number | null): string {
  return v === null ? "–" : v.toFixed(3).replace(/^0/, "");
}

function dateLabel(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function TeamCell({
  team,
  seasonId,
  by,
}: {
  team: StandingsTeam;
  seasonId: number;
  by?: TiebreakKey | null;
}) {
  const tb = by === undefined || by === null || by === "points" ? null : TIEBREAK[by];
  return (
    <span className="with-mark">
      <TeamMark id={team.teamId} abbrev={team.abbrev} name={team.name} size="sm" />
      <a href={href(`teams/${String(team.teamId)}/${String(seasonId)}`)}>{team.name}</a>
      {team.clinch !== null && (
        <abbr className={`clinch c-${team.clinch}`} title={CLINCH[team.clinch]}>
          {team.clinch}
        </abbr>
      )}
      {tb !== null && (
        <abbr className="tiebreak" title={`Tied with the team above; behind on ${tb[1]}`}>
          {tb[0]}
        </abbr>
      )}
    </span>
  );
}

interface Column {
  key: string;
  label: string;
  title: string;
  /** Sort value, higher first; null means the column does not sort. */
  sort: ((t: StandingsTeam) => number) | null;
  cell: (t: StandingsTeam) => ReactNode;
  em?: boolean;
}

type CountKey =
  | "gp"
  | "wins"
  | "losses"
  | "otLosses"
  | "ties"
  | "points"
  | "rw"
  | "row"
  | "goalsFor"
  | "goalsAgainst";

function columns(ties: boolean): Column[] {
  const n = (key: CountKey, label: string, title: string, em = false): Column => ({
    key,
    label,
    title,
    em,
    sort: (t) => t[key],
    cell: (t) => String(t[key]),
  });
  return [
    // Points right after games played, so a phone shows them without scrolling.
    n("gp", "GP", "Games played"),
    n("points", "PTS", "Points", true),
    n("wins", "W", "Wins"),
    n("losses", "L", "Losses"),
    n("otLosses", "OTL", "Overtime and shootout losses"),
    ...(ties ? [n("ties", "T", "Ties")] : []),
    {
      key: "pointsPct",
      label: "P%",
      title: "Points percentage",
      sort: (t) => t.pointsPct ?? 0,
      cell: (t) => pct(t.pointsPct),
    },
    n("rw", "RW", "Regulation wins"),
    n("row", "ROW", "Regulation and overtime wins"),
    n("goalsFor", "GF", "Goals for"),
    n("goalsAgainst", "GA", "Goals against"),
    {
      key: "diff",
      label: "DIFF",
      title: "Goal differential",
      sort: (t) => t.goalsFor - t.goalsAgainst,
      cell: (t) => plusMinus(t.goalsFor - t.goalsAgainst),
    },
    {
      key: "l10",
      label: "L10",
      title: "Last 10 games",
      sort: (t) => 2 * t.lastTen.wins + t.lastTen.otLosses + t.lastTen.ties,
      cell: (t) => record(t.lastTen, ties),
    },
    {
      key: "streak",
      label: "STRK",
      title: "Current streak",
      sort: null,
      cell: (t) => t.streak ?? "–",
    },
  ];
}

function splitColumns(ties: boolean): Column[] {
  const winPts = (r: WinLoss) => 2 * r.wins + r.otLosses + r.ties;
  return [
    {
      key: "home",
      label: "Home",
      title: "Home record",
      sort: (t) => winPts(t.home),
      cell: (t) => record(t.home, ties),
    },
    {
      key: "away",
      label: "Away",
      title: "Away record",
      sort: (t) => winPts(t.away),
      cell: (t) => record(t.away, ties),
    },
    {
      key: "so",
      label: "S/O",
      title: "Shootout wins and losses",
      sort: (t) => t.shootoutWins - t.shootoutLosses,
      cell: (t) => `${String(t.shootoutWins)}-${String(t.shootoutLosses)}`,
    },
    {
      key: "otw",
      label: "OTW",
      title: "Overtime wins (not shootouts)",
      sort: (t) => t.row - t.rw,
      cell: (t) => String(t.row - t.rw),
    },
    {
      key: "l10",
      label: "L10",
      title: "Last 10 games",
      sort: (t) => winPts(t.lastTen),
      cell: (t) => record(t.lastTen, ties),
    },
    {
      key: "streak",
      label: "STRK",
      title: "Current streak",
      sort: null,
      cell: (t) => t.streak ?? "–",
    },
    {
      key: "gfpg",
      label: "GF/GP",
      title: "Goals for per game",
      sort: (t) => (t.gp > 0 ? t.goalsFor / t.gp : 0),
      cell: (t) => (t.gp > 0 ? (t.goalsFor / t.gp).toFixed(2) : "–"),
    },
    {
      key: "gapg",
      label: "GA/GP",
      title: "Goals against per game (fewest first)",
      sort: (t) => (t.gp > 0 ? -t.goalsAgainst / t.gp : 0),
      cell: (t) => (t.gp > 0 ? (t.goalsAgainst / t.gp).toFixed(2) : "–"),
    },
    {
      key: "pace",
      label: "Pace",
      title: "Points over a full season at the current rate",
      sort: (t) => t.pace ?? 0,
      cell: (t) => (t.pace === null ? "–" : String(t.pace)),
      em: true,
    },
    {
      key: "remaining",
      label: "Left",
      title: "Games left",
      sort: null,
      cell: (t) => (t.remaining === null ? "–" : String(t.remaining)),
    },
  ];
}

interface Section {
  /** A divider row such as a division name or "Wild card". */
  heading?: string;
  rows: Ranked[];
  /** Draw the playoff cut line after this many rows. */
  cutAfter?: number;
}

/** A standings table; `sortable` adds header buttons that re-sort a single section. */
function StandingsTable({
  label,
  sections,
  cols,
  teams,
  seasonId,
  sortable = false,
  showRank = true,
}: {
  label: string;
  sections: Section[];
  cols: Column[];
  teams: Lookup;
  seasonId: number;
  sortable?: boolean;
  showRank?: boolean;
}) {
  const [sort, setSort] = useState<string | null>(null);
  const active = cols.find((c) => c.key === sort && c.sort !== null);
  const shown =
    active?.sort == null
      ? sections
      : sections.map((s) => {
          const value = active.sort ?? (() => 0);
          return {
            ...s,
            cutAfter: undefined,
            rows: [...s.rows]
              .sort(
                (a, b) => value(teams.get(b.teamId) ?? EMPTY) - value(teams.get(a.teamId) ?? EMPTY),
              )
              .map((r) => ({ ...r, by: null })),
          };
        });
  const width = cols.length + 1 + (showRank ? 1 : 0);
  return (
    <TableScroll label={label}>
      <table className="stats standings">
        <thead>
          <tr>
            <th scope="col">Team</th>
            {showRank && (
              <th scope="col" className="rank" title="Place">
                #
              </th>
            )}
            {cols.map((c) => (
              <th
                key={c.key}
                scope="col"
                title={c.title}
                aria-sort={
                  sortable && c.sort !== null ? (sort === c.key ? "descending" : "none") : undefined
                }
              >
                {sortable && c.sort !== null ? (
                  <button
                    type="button"
                    className="sort"
                    onClick={() => {
                      setSort(sort === c.key ? null : c.key);
                    }}
                  >
                    {c.label}
                  </button>
                ) : (
                  c.label
                )}
              </th>
            ))}
          </tr>
        </thead>
        {shown.map((s, si) => (
          <tbody key={s.heading ?? si}>
            {s.heading !== undefined && (
              <tr className="group-row">
                <th scope="colgroup" colSpan={width}>
                  {s.heading}
                </th>
              </tr>
            )}
            {s.rows.map((r, i) => {
              const t = teams.get(r.teamId);
              if (t === undefined) return null;
              return (
                <tr key={r.teamId} className={s.cutAfter === i + 1 ? "cut" : undefined}>
                  <th scope="row">
                    <TeamCell team={t} seasonId={seasonId} by={r.by} />
                  </th>
                  {showRank && <td className="rank">{i + 1}</td>}
                  {cols.map((c) => (
                    <td key={c.key} className={c.em === true ? "em" : undefined}>
                      {c.cell(t)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
      {sortable && active !== undefined && (
        <p className="sort-note">
          Sorted by {active.title.toLowerCase()}.{" "}
          <button
            type="button"
            className="link"
            onClick={() => {
              setSort(null);
            }}
          >
            Back to standings order
          </button>
        </p>
      )}
    </TableScroll>
  );
}

const EMPTY: StandingsTeam = {
  teamId: -1,
  name: "",
  abbrev: null,
  conference: null,
  division: null,
  gp: 0,
  wins: 0,
  losses: 0,
  otLosses: 0,
  ties: 0,
  points: 0,
  pointsPct: null,
  rw: 0,
  row: 0,
  shootoutWins: 0,
  shootoutLosses: 0,
  goalsFor: 0,
  goalsAgainst: 0,
  home: { wins: 0, losses: 0, otLosses: 0, ties: 0 },
  away: { wins: 0, losses: 0, otLosses: 0, ties: 0 },
  lastTen: { wins: 0, losses: 0, otLosses: 0, ties: 0 },
  streak: null,
  remaining: null,
  pace: null,
  clinch: null,
};

function SeedLine({
  seed,
  teams,
  seasonId,
}: {
  seed: PlayoffSeed;
  teams: Lookup;
  seasonId: number;
}) {
  const t = teams.get(seed.teamId);
  return (
    <li className="seed">
      <span className="seed-tag">{seed.seed}</span>
      {t === undefined ? (
        <span className="muted">To be decided</span>
      ) : (
        <>
          <TeamCell team={t} seasonId={seasonId} />
          <span className="seed-pts">{t.points} PTS</span>
        </>
      )}
    </li>
  );
}

function Bracket({
  conf,
  teams,
  seasonId,
}: {
  conf: PlayoffConference;
  teams: Lookup;
  seasonId: number;
}) {
  return (
    <Panel title={`${conf.name} conference`} note="First round">
      <div className="panel-body">
        <ol className="bracket">
          {conf.series.map((s, i) => (
            <li key={i} className="series">
              <ol>
                <SeedLine seed={s.high} teams={teams} seasonId={seasonId} />
                <SeedLine seed={s.low} teams={teams} seasonId={seasonId} />
              </ol>
            </li>
          ))}
        </ol>
        {conf.outside.length > 0 && (
          <>
            <h4 className="outside-title">On the outside</h4>
            <ul className="outside">
              {conf.outside.map((o) => {
                const t = teams.get(o.teamId);
                if (t === undefined) return null;
                return (
                  <li key={o.teamId}>
                    <TeamCell team={t} seasonId={seasonId} />
                    <span className="seed-pts">
                      {o.pointsBack === 0 ? "level on points" : `${String(o.pointsBack)} back`}
                    </span>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </Panel>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return <p className="banner">{children}</p>;
}

function NoAlignment({ s }: { s: StandingsResponse }) {
  return (
    <Notice>
      Conference and division alignment for {s.label} isn't loaded yet, so this view is empty. It
      arrives with the next acquisition run; the league table works now.
    </Notice>
  );
}

function body(view: StandingsView, s: StandingsResponse, teams: Lookup, seasonId: number) {
  const ties = s.teams.some((t) => t.ties > 0);
  const cols = columns(ties);
  const group = (g: StandingsGroup, cutAfter?: number): Section => ({
    heading: g.name,
    rows: g.rows,
    cutAfter,
  });
  const aligned = s.conferences.length > 0 || s.divisions.length > 0;
  switch (view) {
    case "league":
      return (
        <Panel title="League">
          <StandingsTable
            label="League standings"
            sections={[{ rows: s.league }]}
            cols={cols}
            teams={teams}
            seasonId={seasonId}
            sortable
          />
        </Panel>
      );
    case "splits":
      return (
        <Panel title="Splits" tone="blue" note="Tap a heading to sort">
          <StandingsTable
            label="Home, away, overtime and form"
            sections={[{ rows: s.league }]}
            cols={splitColumns(ties)}
            teams={teams}
            seasonId={seasonId}
            sortable
          />
        </Panel>
      );
    case "conference":
      if (s.conferences.length === 0) return <NoAlignment s={s} />;
      return s.conferences.map((c) => (
        <Panel key={c.name} title={`${c.name} conference`}>
          <StandingsTable
            label={`${c.name} conference`}
            sections={[{ rows: c.rows }]}
            cols={cols}
            teams={teams}
            seasonId={seasonId}
          />
        </Panel>
      ));
    case "division":
      if (s.divisions.length === 0) return <NoAlignment s={s} />;
      return s.divisions.map((d) => (
        <Panel key={d.name} title={`${d.name} division`}>
          <StandingsTable
            label={`${d.name} division`}
            sections={[{ rows: d.rows }]}
            cols={cols}
            teams={teams}
            seasonId={seasonId}
          />
        </Panel>
      ));
    case "wildcard":
      if (s.wildCard === null)
        return (
          <>
            {aligned ? (
              <Notice>
                Wild cards need two conferences of two divisions; {s.label} was aligned differently.
                Showing the divisions instead.
              </Notice>
            ) : (
              <NoAlignment s={s} />
            )}
            {s.divisions.map((d) => (
              <Panel key={d.name} title={`${d.name} division`}>
                <StandingsTable
                  label={`${d.name} division`}
                  sections={[{ rows: d.rows }]}
                  cols={cols}
                  teams={teams}
                  seasonId={seasonId}
                />
              </Panel>
            ))}
          </>
        );
      return s.wildCard.map((c) => (
        <Panel
          key={c.name}
          title={`${c.name} conference`}
          note="Top 3 per division, then 2 wild cards"
        >
          <StandingsTable
            label={`${c.name} conference wild card`}
            sections={[
              ...c.divisions.map((d) => group(d)),
              { heading: "Wild card", rows: c.race, cutAfter: 2 },
            ]}
            cols={cols}
            teams={teams}
            seasonId={seasonId}
          />
        </Panel>
      ));
    case "playoffs":
      if (s.playoffs === null)
        return aligned ? (
          <Notice>
            The playoff picture uses today's format (top three in each division plus two wild cards
            per conference), which needs two conferences of two divisions. {s.label} was aligned
            differently.
          </Notice>
        ) : (
          <NoAlignment s={s} />
        );
      return (
        <>
          <Notice>
            {s.complete
              ? "Final standings: the first round as seeded by today's format."
              : "If the playoffs started today."}
            {s.playoffsHypothetical &&
              ` ${String(s.label)} used a different playoff format, so this bracket is what today's format would have made of it.`}
          </Notice>
          <div className="panel-grid">
            {s.playoffs.map((c) => (
              <Bracket key={c.name} conf={c} teams={teams} seasonId={seasonId} />
            ))}
          </div>
        </>
      );
  }
}

function Legend({ s }: { s: StandingsResponse }) {
  const marks = new Set(s.teams.map((t) => t.clinch).filter((c) => c !== null));
  const tbs = new Set(
    [...s.league, ...s.conferences.flatMap((c) => c.rows), ...s.divisions.flatMap((d) => d.rows)]
      .map((r) => r.by)
      .filter((b): b is TiebreakKey => b !== null && b !== "points"),
  );
  return (
    <aside className="standings-legend" aria-label="Legend">
      {marks.size > 0 && (
        <p>
          {(["p", "z", "y", "x", "e"] as const)
            .filter((c) => marks.has(c))
            .map((c) => (
              <span key={c}>
                <abbr className={`clinch c-${c}`}>{c}</abbr> {CLINCH[c]}
              </span>
            ))}
          {!s.complete && (
            <span className="muted">
              Marks count points only, so they can trail the league's by a day or two.
            </span>
          )}
        </p>
      )}
      <p>
        Ties on points go to fewer games played, then regulation wins (RW), regulation and overtime
        wins (ROW), wins, head-to-head points (H2H, odd games left out), goal differential and goals
        for.
        {tbs.size > 0 &&
          " A small tag next to a team names the step that put it below the team above."}
        {!s.otLossPoint && " Before 1999-2000 an overtime loss earned no point."}
      </p>
    </aside>
  );
}

export function StandingsPage({ season, view }: { season: string | null; view: StandingsView }) {
  const state = useApi<StandingsResponse>(
    `/standings${season === null ? "" : `?season=${season}`}`,
  );
  const s = state.data;
  const seasonId = s?.seasonId ?? null;
  const teams: Lookup = new Map((s?.teams ?? []).map((t) => [t.teamId, t]));
  // On a phone the switch scrolls: keep the current view in sight.
  const views = useRef<HTMLElement>(null);
  useEffect(() => {
    views.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [view]);
  const query = (v: StandingsView) => ({
    season: season ?? undefined,
    view: v === "wildcard" ? undefined : v,
  });
  return (
    <section>
      <header className="page-head">
        <div className="title-row standings-title">
          <h2>Standings</h2>
          {s !== null && s.seasons.length > 0 && (
            <label className="season-pick">
              <span className="visually-hidden">Season</span>
              <select
                value={String(seasonId ?? "")}
                onChange={(e) => {
                  window.location.hash = href("standings", {
                    season: e.target.value,
                    view: view === "wildcard" ? undefined : view,
                  });
                }}
              >
                {s.seasons.map((o) => (
                  <option key={o.seasonId} value={o.seasonId}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {s !== null && s.through !== null && (
          <p className="muted standings-meta">
            {s.complete ? "Final" : "Through"} {dateLabel(s.through)}
            {s.gamesPerTeam !== null && ` · ${String(s.gamesPerTeam)} games per team`}
          </p>
        )}
        <nav className="toggle views" aria-label="Standings view" ref={views}>
          {VIEWS.map(([key, label]) => (
            <a
              key={key}
              href={href("standings", query(key))}
              aria-current={view === key ? "page" : undefined}
            >
              {label}
            </a>
          ))}
        </nav>
      </header>
      <Status state={state} what="standings" />
      {s !== null && seasonId === null && (
        <Notice>
          No standings yet. They appear once the first regular-season games are loaded.
        </Notice>
      )}
      {s !== null && seasonId !== null && (
        <>
          {s.teams.every((t) => t.gp === 0) && <Notice>No games played yet in {s.label}.</Notice>}
          {body(view, s, teams, seasonId)}
          <Legend s={s} />
        </>
      )}
    </section>
  );
}
