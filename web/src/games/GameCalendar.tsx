import type { CalendarGame, GameCalendar as Calendar } from "@retro-puck/api/game-views";
import { useApi } from "../data";
import { href, useRoute } from "../router";
import { dateLabel, seasonLabel } from "../stats/format";
import { Panel } from "../ui";
import {
  localToday,
  monthOf,
  monthTitle,
  monthWeeks,
  opponent,
  pickMonth,
  playerMonth,
  record,
  scoreLine,
  seasonMonths,
  shortLine,
  startTime,
} from "./calendar";
import "./games.css";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const RESULT_WORDS = { W: "win", L: "loss", OTL: "overtime loss", T: "tie" } as const;

function describe(g: CalendarGame): string {
  const opp = opponent(g);
  const when = dateLabel(g.date, "short");
  const bits = [when, `${opp.at === "vs" ? "vs" : "at"} ${opp.name}`];
  if (g.gameType === 3) bits.push("playoffs");
  if (g.result !== null) {
    const extra =
      g.lastPeriodType === "OT" || g.lastPeriodType === "SO" ? ` ${g.lastPeriodType}` : "";
    bits.push(`${RESULT_WORDS[g.result]} ${scoreLine(g) ?? ""}${extra}`);
  } else if (g.state === "PPD") bits.push("postponed");
  else {
    const t = startTime(g.startTimeUtc);
    if (t !== null) bits.push(t);
  }
  if (g.line !== undefined && g.result !== null && g.loaded)
    bits.push(g.line === null ? "did not play" : shortLine(g.line));
  if (g.result !== null && !g.loaded) bits.push("box score not loaded yet");
  return bits.join(", ");
}

function GameCell({ g }: { g: CalendarGame }) {
  const opp = opponent(g);
  const classes = [
    "cal-game",
    g.result === null ? "upcoming" : `r-${g.result.toLowerCase()}`,
    g.gameType === 3 ? "playoff" : null,
    g.result !== null && !g.loaded ? "pending" : null,
  ]
    .filter((c) => c !== null)
    .join(" ");
  const extra = g.lastPeriodType === "OT" || g.lastPeriodType === "SO" ? g.lastPeriodType : null;
  return (
    <a className={classes} href={href(`games/${String(g.gameId)}`)} aria-label={describe(g)}>
      <span className="cal-opp" aria-hidden="true">
        <span className="cal-at">{opp.at}</span>
        {opp.abbrev}
      </span>
      {g.result !== null ? (
        <span className="cal-result" aria-hidden="true">
          <span className="cal-badge">{g.result}</span>
          <span className="cal-score">
            {scoreLine(g)}
            {extra !== null && <small>{extra}</small>}
          </span>
        </span>
      ) : (
        <span className="cal-time" aria-hidden="true">
          {g.state === "PPD" ? "PPD" : (startTime(g.startTimeUtc) ?? "TBD")}
        </span>
      )}
      {g.line !== undefined && g.result !== null && g.loaded && (
        <span className={g.line === null ? "cal-line dnp" : "cal-line"} aria-hidden="true">
          {g.line === null ? "DNP" : shortLine(g.line)}
        </span>
      )}
    </a>
  );
}

/** Month calendar of a team's games, or of a player's team's games with the player's line.
 * Season and month live in the page's query (?season=20242025&month=2024-12), so the back
 * button from a game returns to the same month. A page that picks the season itself passes
 * `season`, and the calendar drops its own picker. */
export function GameCalendar({
  kind,
  id,
  season: fixed,
}: {
  kind: "team" | "player";
  id: string;
  season?: string;
}) {
  const route = useRoute();
  const asked = fixed ?? route.query.get("season");
  const season = asked !== null && /^\d{8}$/.test(asked) ? asked : null;
  const state = useApi<Calendar>(
    `/games/${kind}s/${id}${season === null ? "" : `?season=${season}`}`,
  );
  const cal = state.data;

  const link = (changes: Record<string, string | undefined>) => {
    const q: Record<string, string | undefined> = Object.fromEntries(route.query);
    return href(route.parts.join("/"), { ...q, ...changes });
  };

  if (cal === null) {
    if (state.error !== null)
      return (
        <p className="banner error" role="alert">
          Couldn't load the schedule: {state.error}
        </p>
      );
    return <p className="loading">Loading schedule…</p>;
  }
  if (cal.seasonId === null || cal.games.length === 0)
    return (
      <Panel title="Schedule">
        <div className="panel-body">
          <p className="muted">
            No games loaded for this {kind} yet. The backfill is still working through the seasons;
            check back later.
          </p>
        </div>
      </Panel>
    );

  const today = localToday();
  const months = seasonMonths(cal.games);
  const month = pickMonth(months, cal.games, route.query.get("month"), today) ?? months[0] ?? "";
  const at = months.indexOf(month);
  const prev = months[at - 1];
  const next = months[at + 1];
  const byDay = new Map<string, CalendarGame[]>();
  for (const g of cal.games) byDay.set(g.date, [...(byDay.get(g.date) ?? []), g]);
  const inMonth = cal.games.filter((g) => monthOf(g.date) === month);
  const monthRecord = record(inMonth);
  const seasonRecord = record(cal.games.filter((g) => g.gameType === 2));
  const monthLine = kind === "player" ? playerMonth(inMonth) : monthRecord;

  return (
    <Panel title="Schedule" note={cal.label ?? undefined} className="calendar">
      <div className="cal-controls">
        {fixed === undefined && (
          <label className="season-pick cal-season">
            <span className="visually-hidden">Season</span>
            <select
              value={String(cal.seasonId)}
              onChange={(e) => {
                window.location.hash = link({ season: e.target.value, month: undefined });
              }}
            >
              {cal.seasons.map((s) => (
                <option key={s} value={s}>
                  {seasonLabel(s)}
                </option>
              ))}
            </select>
          </label>
        )}
        <nav className="cal-nav" aria-label="Month">
          {prev === undefined ? (
            <span className="cal-step" aria-hidden="true" />
          ) : (
            <a className="cal-step" href={link({ month: prev })} aria-label={monthTitle(prev)}>
              ‹ <span>{monthTitle(prev, "short")}</span>
            </a>
          )}
          <h4 aria-live="polite">{monthTitle(month)}</h4>
          {next === undefined ? (
            <span className="cal-step" aria-hidden="true" />
          ) : (
            <a className="cal-step" href={link({ month: next })} aria-label={monthTitle(next)}>
              <span>{monthTitle(next, "short")}</span> ›
            </a>
          )}
        </nav>
      </div>
      <table className="cal">
        <caption className="visually-hidden">
          {cal.name} games, {monthTitle(month)}
        </caption>
        <thead>
          <tr>
            {WEEKDAYS.map((d) => (
              <th key={d} scope="col">
                <abbr title={d}>{d.slice(0, 1)}</abbr>
                <span aria-hidden="true">{d.slice(1)}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {monthWeeks(month).map((week, i) => (
            <tr key={i}>
              {week.map((day, j) => (
                <td
                  key={day ?? `x${String(j)}`}
                  className={day === null ? "off" : day === today ? "today" : undefined}
                >
                  {day !== null && (
                    <>
                      <span className="cal-day">{Number(day.slice(8))}</span>
                      {(byDay.get(day) ?? []).map((g) => (
                        <GameCell key={g.gameId} g={g} />
                      ))}
                    </>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="cal-foot">
        <dl className="cal-sums">
          {monthLine !== null && (
            <div>
              <dt>{monthTitle(month, "short")}</dt>
              <dd>{monthLine}</dd>
            </div>
          )}
          {kind === "team" && seasonRecord !== null && (
            <div>
              <dt>Season</dt>
              <dd>{seasonRecord}</dd>
            </div>
          )}
        </dl>
        <ul className="cal-legend" aria-label="Legend">
          <li>
            <span className="cal-badge r-w">W</span> Win
          </li>
          <li>
            <span className="cal-badge r-l">L</span> Loss
          </li>
          <li>
            <span className="cal-badge r-otl">OTL</span> OT/SO loss
          </li>
          <li>
            <span className="swatch playoff" /> Playoffs
          </li>
          <li>
            <span className="swatch pending" /> Box score loading
          </li>
        </ul>
      </div>
    </Panel>
  );
}
