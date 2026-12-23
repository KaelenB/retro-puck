import {
  LEADER_CATEGORIES,
  type LeaderBoards,
  type LeaderCategory,
  type LeaderEntry,
  type LeaderFormat,
  type LeaderScope,
  type LeaderSpan,
  type LeaderTable,
} from "@retro-puck/api/leader-views";
import type { TeamDetail } from "@retro-puck/api/views";
import { useState } from "react";
import { useApi } from "../data";
import { href } from "../router";
import { TeamMark } from "../marks";
import { Status } from "./Status";
import {
  count,
  DASH,
  num,
  percent,
  plusMinus,
  seasonLabel,
  signed,
  svPct,
  toi,
  type GameType,
} from "./format";
import { PageHead, Panel, Switch, TableScroll, usePageTitle } from "../ui";
import "./leaders.css";

/** A leaderboard value in the shared formats (see format.ts and the design guide). */
export function leaderValue(format: LeaderFormat, v: number | null | undefined): string {
  switch (format) {
    case "count":
      return count(v);
    case "signed":
      return plusMinus(v);
    case "signed1":
      return signed(v, 1);
    case "signed2":
      return signed(v, 2);
    case "rate":
      return svPct(v);
    case "pct":
      return percent(v);
    case "perGame":
      return num(v, 2);
    case "dec1":
      return num(v, 1);
    case "dec3":
      return num(v, 3);
    case "toi":
      return toi(v);
    default: {
      const never: never = format;
      return String(never);
    }
  }
}

export function category(scope: LeaderScope, key: string): LeaderCategory | undefined {
  return LEADER_CATEGORIES[scope].find((c) => c.key === key);
}

/** What a set of leaderboards covers; also the query of the full-table page. */
export interface LeaderFilter {
  scope: LeaderScope;
  span: LeaderSpan;
  season: string | null;
  team: string | null;
  type: GameType;
  pos: "F" | "D" | null;
  minGp?: string | null;
  limit?: string | null;
}

function query(f: LeaderFilter, extra: Record<string, string | undefined> = {}) {
  return {
    span: f.span === "season" ? undefined : f.span,
    season: f.span === "season" ? (f.season ?? undefined) : undefined,
    team: f.team ?? undefined,
    pos: f.scope === "skaters" ? (f.pos ?? undefined) : undefined,
    type: f.type === "playoffs" ? "playoffs" : undefined,
    minGp: f.minGp ?? undefined,
    limit: f.limit ?? undefined,
    ...extra,
  };
}

function apiPath(path: string, q: Record<string, string | undefined>): string {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== "") s.set(k, v);
  const qs = s.toString();
  return qs === "" ? path : `${path}?${qs}`;
}

/** Link to the full, ranked table of one category. */
export function leadersHref(f: LeaderFilter, stat: string): string {
  return href(`leaders/${f.scope}/${stat}`, query(f));
}

const typeArg = (type: GameType) => ({ type: type === "playoffs" ? type : undefined });

/** Name cell of a ranked line: a player or a team, with the season when rows are seasons. */
function Who({ entry, f }: { entry: LeaderEntry; f: LeaderFilter }) {
  const l = entry.line;
  const season = l.seasonId === null ? null : seasonLabel(l.seasonId);
  if (f.scope === "teams") {
    return (
      <span className="with-mark">
        <TeamMark id={l.id} abbrev={l.teams} name={l.name} size="sm" />
        <a href={href(`teams/${String(l.id)}/${String(l.seasonId ?? "")}`, typeArg(f.type))}>
          {f.span === "single" && season !== null ? season : l.name}
        </a>
      </span>
    );
  }
  return <a href={href(`players/${String(l.id)}`, typeArg(f.type))}>{l.name}</a>;
}

/** Small mono note after a name: team(s) for league boards, the season for single seasons. */
function note(entry: LeaderEntry, f: LeaderFilter): string | null {
  if (f.scope === "teams") return f.span === "single" ? null : entry.line.teams;
  if (f.span === "single" && entry.line.seasonId !== null) return seasonLabel(entry.line.seasonId);
  return f.team === null ? entry.line.teams : null;
}

/** One category as a card: its top rows, the leader on a gold strip. */
function LeaderCard({
  cat,
  rows,
  f,
}: {
  cat: LeaderCategory;
  rows: LeaderEntry[];
  f: LeaderFilter;
}) {
  return (
    <li className="leader-card">
      <h4>
        <a href={leadersHref(f, cat.key)}>{cat.label}</a>
        <abbr title={cat.title}>{cat.abbr}</abbr>
      </h4>
      <ol className="leader-list">
        {rows.map((r) => {
          const n = note(r, f);
          return (
            <li key={`${String(r.line.id)}-${String(r.line.seasonId)}`}>
              <span className="leader-rank">{r.rank}</span>
              <span className="leader-who">
                <Who entry={r} f={f} />
                {n !== null && <small>{n}</small>}
              </span>
              <span className="leader-value">
                {leaderValue(cat.format, r.line.values[cat.key])}
              </span>
            </li>
          );
        })}
      </ol>
    </li>
  );
}

/** Phones show this many cards until "All categories" is pressed (see leaders.css). */
const PHONE_CARDS = 6;

/** The cards for one scope and span: every category with data, top `top` each. */
export function LeaderCards({ f, top = 5 }: { f: LeaderFilter; top?: number }) {
  const state = useApi<LeaderBoards>(
    apiPath(`/leaders/${f.scope}`, query(f, { top: String(top) })),
  );
  const b = state.data;
  const [open, setOpen] = useState(false);
  return (
    <>
      <Status state={state} what="leaders" />
      {b !== null && b.boards.length === 0 && (
        <p className="panel-body muted">No leaders yet: no games loaded for this view.</p>
      )}
      {b !== null && b.boards.length > 0 && (
        <>
          <ul className={open ? "leader-grid open" : "leader-grid"}>
            {b.boards.map((board) => {
              const cat = category(f.scope, board.key);
              return cat === undefined ? null : (
                <LeaderCard key={board.key} cat={cat} rows={board.rows} f={f} />
              );
            })}
          </ul>
          {!open && b.boards.length > PHONE_CARDS && (
            <p className="leader-more">
              <button
                type="button"
                onClick={() => {
                  setOpen(true);
                }}
              >
                All {b.boards.length} categories
              </button>
            </p>
          )}
          {b.boards.some((x) => category(f.scope, x.key)?.qualified === true) && (
            <p className="leader-foot muted">
              Rates need {count(b.minGp)}+ games played
              {f.scope === "skaters" && b.boards.some((x) => x.key === "faceoffPct") && (
                <>; faceoff % also a quarter of the most faceoffs taken</>
              )}
              . Category names open the full table.
            </p>
          )}
        </>
      )}
    </>
  );
}

const SCOPE_LABEL: Record<LeaderScope, string> = {
  skaters: "Skaters",
  goalies: "Goalies",
  teams: "Teams",
};
const SPAN_LABEL: Record<LeaderSpan, string> = {
  season: "Season",
  career: "Career",
  single: "Single season",
};
const POS_OPTIONS = [
  ["all", "All"],
  ["F", "Forwards"],
  ["D", "Defense"],
] as const;

/** Scopes a span offers: team seasons have no career totals. */
function scopesFor(span: LeaderSpan, scopes: readonly LeaderScope[]): LeaderScope[] {
  return scopes.filter((s) => !(s === "teams" && span === "career"));
}

/**
 * A panel of leader cards with its own switches (scope, span, position). Used on the season
 * page (league leaders) and the team page (team and franchise leaders).
 */
export function LeadersPanel({
  title,
  note: panelNote,
  scopes,
  spans = ["season"],
  season,
  team,
  type,
  top = 5,
}: {
  title: string;
  note?: string;
  scopes: readonly LeaderScope[];
  spans?: readonly LeaderSpan[];
  season: string | null;
  team: string | null;
  type: GameType;
  top?: number;
}) {
  const [span, setSpan] = useState<LeaderSpan>(spans[0] ?? "season");
  const offered = scopesFor(span, scopes);
  const [picked, setScope] = useState<LeaderScope>(scopes[0] ?? "skaters");
  const scope = offered.includes(picked) ? picked : (offered[0] ?? "skaters");
  const [pos, setPos] = useState<"all" | "F" | "D">("all");
  const f: LeaderFilter = {
    scope,
    span,
    season,
    team,
    type,
    pos: scope === "skaters" && pos !== "all" ? pos : null,
  };
  return (
    <Panel
      title={title}
      tone="blue"
      note={panelNote}
      className="leaders"
      tools={
        <>
          {spans.length > 1 && (
            <Switch
              label="Span"
              options={spans.map((s) => [s, SPAN_LABEL[s]] as const)}
              value={span}
              onChange={setSpan}
            />
          )}
          {offered.length > 1 && (
            <Switch
              label="Who"
              options={offered.map((s) => [s, SCOPE_LABEL[s]] as const)}
              value={scope}
              onChange={setScope}
            />
          )}
          {scope === "skaters" && (
            <Switch label="Position" options={POS_OPTIONS} value={pos} onChange={setPos} />
          )}
        </>
      }
    >
      <LeaderCards f={f} top={top} />
    </Panel>
  );
}

const LIMITS = [
  ["25", "Top 25"],
  ["50", "Top 50"],
  ["all", "All"],
] as const;

const MIN_GP: Record<LeaderSpan, readonly number[]> = {
  season: [1, 10, 20, 41, 60],
  single: [1, 10, 20, 41, 60],
  career: [1, 50, 100, 250, 500],
};

/** Reads the full-table page's filter from the route. */
export function leaderFilterOf(scope: string, query: URLSearchParams, type: GameType) {
  const s: LeaderScope = scope === "goalies" || scope === "teams" ? scope : "skaters";
  const spanQ = query.get("span");
  const span: LeaderSpan = spanQ === "career" || spanQ === "single" ? spanQ : "season";
  const pos = query.get("pos");
  const num8 = (v: string | null) => (v !== null && /^\d{1,8}$/.test(v) ? v : null);
  const f: LeaderFilter = {
    scope: s,
    span,
    season: num8(query.get("season")),
    team: num8(query.get("team")),
    type,
    pos: pos === "F" || pos === "D" ? pos : null,
    minGp: num8(query.get("minGp")),
    limit: query.get("limit") === "all" ? "all" : num8(query.get("limit")),
  };
  return f;
}

/** #/leaders/:scope/:stat: one category ranked in full, with every column of the scope. */
export function LeadersPage({ f, stat }: { f: LeaderFilter; stat: string }) {
  const cat = category(f.scope, stat) ?? LEADER_CATEGORIES[f.scope][0];
  const key = cat?.key ?? stat;
  const state = useApi<LeaderTable>(apiPath(`/leaders/${f.scope}/${key}`, query(f)));
  const team = useApi<TeamDetail>(f.team === null ? null : `/teams/${f.team}`);
  const t = state.data;
  const teamName = team.data?.name ?? null;
  const seasonText = f.season === null ? null : seasonLabel(Number(f.season));
  const where =
    f.span === "season"
      ? [teamName, seasonText].filter((x) => x !== null).join(" ")
      : `${teamName ?? "Franchise"} ${f.span === "career" ? "career" : "single-season"}`;
  const title = `${cat?.label ?? stat} leaders`;
  usePageTitle(`${title}${where === "" ? "" : ` · ${where}`}`);
  const go = (patch: Partial<LeaderFilter>, nextStat = key) => {
    window.location.hash = leadersHref({ ...f, ...patch }, nextStat);
  };
  const cols = (t?.columns ?? [])
    .map((k) => category(f.scope, k))
    .filter((c): c is LeaderCategory => c !== undefined);
  const seasonCol = f.span === "single" || f.scope === "teams";
  const options = LEADER_CATEGORIES[f.scope].filter(
    (c) => c.key === key || t === null || t.columns.includes(c.key),
  );
  const scopes = scopesFor(f.span, ["skaters", "goalies", "teams"]);
  return (
    <section>
      <PageHead
        title={title}
        crumbs={
          <>
            {f.team !== null && (
              <a
                href={href(
                  f.season === null || f.span !== "season"
                    ? `teams/${f.team}`
                    : `teams/${f.team}/${f.season}`,
                  typeArg(f.type),
                )}
              >
                {teamName ?? "Team"}
              </a>
            )}
            {f.team === null && f.season !== null && (
              <a href={href(`seasons/${f.season}`, typeArg(f.type))}>{seasonText} season</a>
            )}
          </>
        }
        meta={
          <p>
            {where === "" ? null : `${where} · `}
            {f.type === "playoffs" ? "Playoffs" : "Regular season"}
            {t !== null && (
              <>
                {" "}
                · {count(t.total)} ranked
                {cat?.qualified === true && <> · {count(t.minGp)}+ GP to qualify</>}
              </>
            )}
          </p>
        }
        actions={
          <nav className="toggle" aria-label="Game type">
            <a
              href={leadersHref({ ...f, type: "regular" }, key)}
              aria-current={f.type === "regular" ? "page" : undefined}
            >
              Regular season
            </a>
            <a
              href={leadersHref({ ...f, type: "playoffs" }, key)}
              aria-current={f.type === "playoffs" ? "page" : undefined}
            >
              Playoffs
            </a>
          </nav>
        }
      >
        <div className="leader-controls">
          <label className="season-pick">
            <span className="visually-hidden">Category</span>
            <select
              value={key}
              onChange={(e) => {
                go({}, e.target.value);
              }}
            >
              {options.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          {scopes.length > 1 && (
            <Switch
              label="Who"
              options={scopes.map((s) => [s, SCOPE_LABEL[s]] as const)}
              value={f.scope}
              onChange={(scope) => {
                go({ scope }, LEADER_CATEGORIES[scope][0]?.key);
              }}
            />
          )}
          {f.team !== null && (
            <Switch
              label="Span"
              options={(["season", "career", "single"] as const)
                .filter((s) => s !== "season" || f.season !== null)
                .filter((s) => !(s === "career" && f.scope === "teams"))
                .map((s) => [s, SPAN_LABEL[s]] as const)}
              value={f.span}
              onChange={(span) => {
                go({ span, minGp: null });
              }}
            />
          )}
          {f.scope === "skaters" && (
            <Switch
              label="Position"
              options={POS_OPTIONS}
              value={f.pos ?? "all"}
              onChange={(p) => {
                go({ pos: p === "all" ? null : p });
              }}
            />
          )}
          {f.scope !== "teams" && (
            <label className="season-pick">
              <span className="visually-hidden">Minimum games for rates</span>
              <select
                value={f.minGp ?? ""}
                onChange={(e) => {
                  go({ minGp: e.target.value === "" ? null : e.target.value });
                }}
              >
                <option value="">
                  Min GP: auto{t !== null && f.minGp === null ? ` (${String(t.minGp)})` : ""}
                </option>
                {MIN_GP[f.span].map((m) => (
                  <option key={m} value={String(m)}>
                    Min GP: {m}
                  </option>
                ))}
                {f.minGp !== null && !MIN_GP[f.span].includes(Number(f.minGp)) && (
                  <option value={f.minGp}>Min GP: {f.minGp}</option>
                )}
              </select>
            </label>
          )}
          <Switch
            label="Rows"
            options={LIMITS}
            value={f.limit === "all" || f.limit === "50" ? f.limit : "25"}
            onChange={(limit) => {
              go({ limit: limit === "25" ? null : limit });
            }}
          />
        </div>
      </PageHead>
      <Status state={state} what="leaders" />
      {t !== null && (
        <Panel
          title={cat?.label ?? stat}
          note={
            t.total > t.rows.length
              ? `Top ${count(t.rows.length)} of ${count(t.total)}`
              : `${count(t.total)} ranked`
          }
        >
          {t.rows.length === 0 ? (
            <p className="panel-body muted">Nobody qualifies yet.</p>
          ) : (
            <TableScroll label={`${cat?.label ?? stat} leaders`}>
              <table className="stats leader-table">
                <thead>
                  <tr>
                    <th scope="col" className="text">
                      {f.scope === "teams" ? "Team" : "Player"}
                    </th>
                    <th scope="col">
                      <abbr title="Rank">Rk</abbr>
                    </th>
                    {f.scope === "skaters" && (
                      <th scope="col" className="text">
                        <abbr title="Position">Pos</abbr>
                      </th>
                    )}
                    {f.scope !== "teams" && f.team === null && (
                      <th scope="col" className="text">
                        Team
                      </th>
                    )}
                    {seasonCol && (
                      <th scope="col" className="text">
                        Season
                      </th>
                    )}
                    <th scope="col">
                      <abbr title="Games played">GP</abbr>
                    </th>
                    {cols
                      .filter((c) => !(f.scope === "goalies" && c.key === "gp"))
                      .map((c) => (
                        <th
                          key={c.key}
                          scope="col"
                          aria-sort={
                            c.key === key
                              ? c.ascending === true
                                ? "ascending"
                                : "descending"
                              : "none"
                          }
                        >
                          <button
                            type="button"
                            className="sort"
                            onClick={() => {
                              go({}, c.key);
                            }}
                          >
                            <abbr title={c.title}>{c.abbr}</abbr>
                          </button>
                        </th>
                      ))}
                  </tr>
                </thead>
                <tbody>
                  {t.rows.map((r) => (
                    <tr key={`${String(r.line.id)}-${String(r.line.seasonId)}`}>
                      <th scope="row" className="text">
                        {f.scope === "teams" ? (
                          <span className="with-mark">
                            <TeamMark
                              id={r.line.id}
                              abbrev={r.line.teams}
                              name={r.line.name}
                              size="sm"
                            />
                            <a
                              href={href(
                                `teams/${String(r.line.id)}/${String(r.line.seasonId ?? "")}`,
                                typeArg(f.type),
                              )}
                            >
                              {r.line.name}
                            </a>
                          </span>
                        ) : (
                          <a href={href(`players/${String(r.line.id)}`, typeArg(f.type))}>
                            {r.line.name}
                          </a>
                        )}
                      </th>
                      <td className="muted">{r.rank}</td>
                      {f.scope === "skaters" && <td className="text">{r.line.position ?? DASH}</td>}
                      {f.scope !== "teams" && f.team === null && (
                        <td className="text">{r.line.teams ?? DASH}</td>
                      )}
                      {seasonCol && (
                        <td className="text">
                          {r.line.seasonId === null ? DASH : seasonLabel(r.line.seasonId)}
                        </td>
                      )}
                      <td>{r.line.gp}</td>
                      {cols
                        .filter((c) => !(f.scope === "goalies" && c.key === "gp"))
                        .map((c) => (
                          <td key={c.key} className={c.key === key ? "em" : undefined}>
                            {leaderValue(c.format, r.line.values[c.key])}
                          </td>
                        ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroll>
          )}
        </Panel>
      )}
    </section>
  );
}
