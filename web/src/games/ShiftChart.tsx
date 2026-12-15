import type {
  GameShifts,
  GameSide,
  LineupGroup,
  ShiftPeriod,
  ShiftPlayer,
} from "@retro-puck/api/game-views";
import { useApi } from "../data";
import { href } from "../router";
import { count, toi } from "../stats/format";
import { Abbr, Panel, TableScroll } from "../ui";
import {
  Gantt,
  RowName,
  TableView,
  type GanttGroup,
  type GanttMarker,
  type GanttTick,
} from "./Gantt";

const code = (s: GameSide) => s.abbrev ?? s.name.slice(0, 3).toUpperCase();

export const GROUP_NAMES: Record<LineupGroup, string> = {
  F: "forwards",
  D: "defense",
  G: "goalies",
};
const GROUPS: LineupGroup[] = ["F", "D", "G"];

/** Where each period starts on one continuous game clock, in seconds. */
export function periodOffsets(periods: ShiftPeriod[]): Map<number, number> {
  const out = new Map<number, number>();
  let at = 0;
  for (const p of periods) {
    out.set(p.period, at);
    at += p.length;
  }
  return out;
}

/** "Avery Stone, shift 4 of 22: 1st 6:10 to 6:55 (0:45)". */
export function shiftReadout(p: ShiftPlayer, i: number, periodLabel: string): string {
  const s = p.shifts[i];
  if (s === undefined) return p.name;
  return `${p.name}, shift ${String(i + 1)} of ${String(p.shifts.length)}: ${periodLabel} ${toi(s.start)} to ${toi(s.end)} (${toi(s.end - s.start)})`;
}

function Chart({ data }: { data: GameShifts }) {
  const offsets = periodOffsets(data.periods);
  const labels = new Map(data.periods.map((p) => [p.period, p.label]));
  const total = data.periods.reduce((a, p) => a + p.length, 0);
  const sides: [GameSide, "away" | "home"][] = [
    [data.away, "away"],
    [data.home, "home"],
  ];

  const groups: GanttGroup[] = sides.flatMap(([side, where]) =>
    GROUPS.map((group) => ({
      label: `${code(side)} ${GROUP_NAMES[group]}`,
      rows: data.players[where]
        .filter((p) => p.group === group)
        .map((p) => ({
          id: p.playerId,
          name: (
            <a href={href(`players/${String(p.playerId)}`)}>
              <RowName name={p.name} />
            </a>
          ),
          meta: toi(p.toi),
          bars: p.shifts.map((s, i) => {
            const at = offsets.get(s.period) ?? 0;
            return {
              start: at + s.start,
              end: at + s.end,
              className: where,
              readout: shiftReadout(p, i, labels.get(s.period) ?? ""),
            };
          }),
        })),
    })),
  );

  const ticks: GanttTick[] = data.periods.flatMap((p) => {
    const at = offsets.get(p.period) ?? 0;
    const minutes = [5, 10, 15].filter((m) => m * 60 < p.length);
    return [
      { at, label: p.label, major: true },
      ...minutes.map((m) => ({ at: at + m * 60, label: String(m) })),
    ];
  });

  const team = (id: number | null) =>
    id === data.home.teamId ? data.home : id === data.away.teamId ? data.away : null;
  const markers: GanttMarker[] = data.events.map((e) => {
    const side = team(e.teamId);
    return {
      at: (offsets.get(e.period) ?? 0) + e.time,
      className: `${e.kind} ${side === data.home ? "home" : "away"}`,
      readout: `${labels.get(e.period) ?? ""} ${toi(e.time)}${side === null ? "" : ` ${code(side)}`}: ${e.label}`,
    };
  });

  return (
    <Gantt
      label="Shift chart"
      total={total}
      groups={groups}
      ticks={ticks}
      markers={markers}
      minWidth={42}
      hint="Hover or tap a shift, goal or penalty."
      legend={
        <ul className="chart-legend">
          <li className="series-2">{code(data.away)}</li>
          <li className="series-1">{code(data.home)}</li>
          <li className="gantt-key goal">Goal</li>
          <li className="gantt-key penalty">Penalty</li>
        </ul>
      }
    />
  );
}

function ShiftTable({ data, where }: { data: GameShifts; where: "away" | "home" }) {
  const side = data[where];
  const labels = new Map(data.periods.map((p) => [p.period, p.label]));
  const rows = data.players[where];
  return (
    <TableScroll label={`${side.name} shifts`}>
      <table className="stats">
        <thead>
          <tr>
            <th scope="col">{code(side)}</th>
            <th scope="col">
              <Abbr k="Pos" />
            </th>
            <th scope="col">
              <Abbr k="SHF" />
            </th>
            <th scope="col">
              <Abbr k="TOI" />
            </th>
            <th scope="col">
              <Abbr k="Avg" />
            </th>
            <th scope="col" className="text">
              Shifts
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.playerId}>
              <th scope="row">
                <a href={href(`players/${String(p.playerId)}`)}>{p.name}</a>
              </th>
              <td>{p.position ?? p.group}</td>
              <td>{count(p.shifts.length)}</td>
              <td>{toi(p.toi)}</td>
              <td>{toi(p.shifts.length === 0 ? null : p.toi / p.shifts.length)}</td>
              <td className="text gantt-list">
                {p.shifts
                  .map((s) => `${labels.get(s.period) ?? ""} ${toi(s.start)}-${toi(s.end)}`)
                  .join(", ")}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableScroll>
  );
}

/** Game shift chart: every player's shifts on one game clock, goals and penalties marked. */
export function ShiftChart({ gameId }: { gameId: number }) {
  const state = useApi<GameShifts>(`/games/${String(gameId)}/shifts`);
  const data = state.data;
  if (data === null || data.periods.length === 0) return null;
  const players = data.players.home.length + data.players.away.length;
  return (
    <Panel title="Shift chart" tone="ink" note={`${String(players)} players`}>
      <Chart data={data} />
      <TableView>
        <ShiftTable data={data} where="away" />
        <ShiftTable data={data} where="home" />
      </TableView>
    </Panel>
  );
}
