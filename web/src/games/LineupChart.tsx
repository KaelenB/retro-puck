import type {
  LineupCell,
  LineupGame,
  LineupGroup,
  LineupPlayer,
  TeamLineup,
} from "@retro-puck/api/game-views";
import { useApi } from "../data";
import { href } from "../router";
import { count, dateLabel, toi, type GameType } from "../stats/format";
import { Abbr, Panel, TableScroll } from "../ui";
import { Gantt, RowName, TableView, type GanttGroup, type GanttTick } from "./Gantt";
import { GROUP_NAMES } from "./ShiftChart";

const GROUPS: LineupGroup[] = ["F", "D", "G"];
const MIN = 60;

/** A goalie with no ice time was dressed as the backup. */
const played = (p: LineupPlayer, c: LineupCell) => p.group !== "G" || (c.toi ?? 0) > 0;

/** Ramp step for a game's ice time: skaters by minutes, goalies by full or part game. */
export function toiStep(group: LineupGroup, seconds: number | null): string {
  if (seconds === null) return "step-na";
  if (group === "G") return seconds <= 0 ? "backup" : seconds >= 50 * MIN ? "step-4" : "step-2";
  return seconds >= 20 * MIN
    ? "step-4"
    : seconds >= 16 * MIN
      ? "step-3"
      : seconds >= 12 * MIN
        ? "step-2"
        : "step-1";
}

const gameLabel = (g: LineupGame) =>
  `${dateLabel(g.date, "short")} ${g.home ? "vs" : "@"} ${g.opponent}${g.result === null ? "" : ` (${g.result})`}`;

/** "Avery Stone: Oct 12 vs BAY (W), 18:32" or "..., dressed as the backup". */
export function lineupReadout(p: LineupPlayer, g: LineupGame, c: LineupCell): string {
  const what = played(p, c)
    ? c.toi === null
      ? "played"
      : `${toi(c.toi)} TOI`
    : "dressed as the backup";
  return `${p.name}: ${gameLabel(g)}, ${what}`;
}

/** Month starts along the game axis: "Oct", "Nov". */
export function monthTicks(games: LineupGame[]): GanttTick[] {
  const ticks: GanttTick[] = [];
  let last = "";
  games.forEach((g, i) => {
    const month = g.date.slice(0, 7);
    if (month === last) return;
    last = month;
    ticks.push({
      at: i,
      label: dateLabel(`${month}-01`, "short").split(" ")[0] ?? "",
      major: true,
    });
  });
  return ticks;
}

function Chart({ data }: { data: TeamLineup }) {
  const groups: GanttGroup[] = GROUPS.map((group) => ({
    label: GROUP_NAMES[group].replace(/^./, (c) => c.toUpperCase()),
    rows: data.players
      .filter((p) => p.group === group)
      .map((p) => ({
        id: p.playerId,
        name: (
          <a href={href(`players/${String(p.playerId)}`)}>
            <RowName name={p.name} />
          </a>
        ),
        meta: `${String(p.games.filter((c) => c !== null && played(p, c)).length)} GP`,
        bars: p.games.flatMap((c, i) => {
          const g = data.games[i];
          return c === null || g === undefined
            ? []
            : [
                {
                  start: i,
                  end: i + 1,
                  className: `cell ${toiStep(p.group, c.toi)}`,
                  readout: lineupReadout(p, g, c),
                },
              ];
        }),
      })),
  }));
  return (
    <Gantt
      label="Lineup by game"
      total={data.games.length}
      groups={groups}
      ticks={monthTicks(data.games)}
      minWidth={Math.max(16, data.games.length * 0.6)}
      hint="Hover or tap a game. Gaps are games out of the lineup. For goalies, 20:00+ means a full game."
      legend={
        <ul className="chart-legend gantt-steps">
          <li className="step-1">Under 12:00</li>
          <li className="step-2">12:00+</li>
          <li className="step-3">16:00+</li>
          <li className="step-4">20:00+</li>
          <li className="backup">Backup goalie</li>
        </ul>
      }
    />
  );
}

function LineupTable({ data }: { data: TeamLineup }) {
  return (
    <TableScroll label="Lineup by player">
      <table className="stats">
        <thead>
          <tr>
            <th scope="col">Player</th>
            <th scope="col">
              <Abbr k="Pos" />
            </th>
            <th scope="col">
              <Abbr k="GP" />
            </th>
            <th scope="col">
              <Abbr k="TOI/GP" />
            </th>
            <th scope="col" className="text">
              Not in lineup
            </th>
          </tr>
        </thead>
        <tbody>
          {data.players.map((p) => {
            const games = p.games.flatMap((c) => (c !== null && played(p, c) ? [c] : []));
            const timed = games.filter((c) => c.toi !== null);
            const out = data.games.filter((_, i) => p.games[i] === null);
            return (
              <tr key={p.playerId}>
                <th scope="row">
                  <a href={href(`players/${String(p.playerId)}`)}>{p.name}</a>
                </th>
                <td>{p.position ?? p.group}</td>
                <td>{count(games.length)}</td>
                <td>
                  {toi(
                    timed.length === 0
                      ? null
                      : timed.reduce((a, c) => a + (c.toi ?? 0), 0) / timed.length,
                  )}
                </td>
                <td className="text gantt-list">
                  {out.length === 0
                    ? "Every game"
                    : `${String(out.length)}: ${out.map((g) => dateLabel(g.date, "short")).join(", ")}`}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </TableScroll>
  );
}

/** Team lineup Gantt for one season: who dressed in each game, shaded by ice time. */
export function LineupChart({
  teamId,
  seasonId,
  type,
}: {
  teamId: string;
  seasonId: string;
  type: GameType;
}) {
  const query = type === "playoffs" ? "&type=playoffs" : "";
  const state = useApi<TeamLineup>(`/games/teams/${teamId}/lineup?season=${seasonId}${query}`);
  const data = state.data;
  if (data === null || data.games.length === 0) return null;
  return (
    <Panel title="Lineup by game" tone="ink" note={`${String(data.games.length)} games loaded`}>
      <Chart data={data} />
      <TableView>
        <LineupTable data={data} />
      </TableView>
    </Panel>
  );
}
