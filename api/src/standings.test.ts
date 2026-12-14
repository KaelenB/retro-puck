import { describe, expect, test } from "vitest";
import type { StandingsTeam } from "./routes/views.ts";
import {
  clinches,
  headToHead,
  picture,
  rank,
  tally,
  type GameRow,
  type TeamInfo,
} from "./standings.ts";

const SEASON = 20242025;
let nextId = 1;
let day = 0;

/** A final game; dates advance so the input order is the order played. */
function game(home: number, away: number, hs: number, as: number, last = "REG"): GameRow {
  day += 1;
  const d = new Date(Date.UTC(2024, 9, 1) + day * 86_400_000);
  return {
    gameId: nextId++,
    date: d.toISOString().slice(0, 10),
    homeId: home,
    awayId: away,
    homeScore: hs,
    awayScore: as,
    lastPeriod: last,
  };
}

function info(
  teamId: number,
  conference: string | null = null,
  division: string | null = null,
): TeamInfo {
  return {
    teamId,
    name: `Team ${String(teamId).padStart(2, "0")}`,
    abbrev: null,
    conference,
    division,
  };
}

/** A tallied team with chosen totals, for ranking tests. */
function team(teamId: number, over: Partial<StandingsTeam> = {}): StandingsTeam {
  const [t] = tally(SEASON, [info(teamId)], [], 82);
  if (t === undefined) throw new Error("no team");
  return { ...t, ...over };
}

describe("tally", () => {
  test("counts results, regulation and overtime wins, splits, last ten and streak", () => {
    const games = [
      game(1, 2, 3, 1), // 1 W reg at home
      game(2, 1, 2, 3, "OT"), // 1 W OT away, 2 OTL
      game(1, 2, 2, 3, "SO"), // 1 OTL (SO) at home, 2 W SO
      game(2, 1, 4, 0), // 1 L away
      game(2, 1, 1, 2, "SO"), // 1 W SO away
    ];
    const [a, b] = tally(SEASON, [info(1), info(2)], games, 82);
    expect(a).toMatchObject({
      gp: 5,
      wins: 3,
      losses: 1,
      otLosses: 1,
      points: 7,
      rw: 1,
      row: 2,
      shootoutWins: 1,
      shootoutLosses: 1,
      goalsFor: 10,
      goalsAgainst: 11,
      home: { wins: 1, losses: 0, otLosses: 1, ties: 0 },
      away: { wins: 2, losses: 1, otLosses: 0, ties: 0 },
      lastTen: { wins: 3, losses: 1, otLosses: 1, ties: 0 },
      streak: "W1",
      remaining: 77,
      pointsPct: 0.7,
      pace: 115,
    });
    expect(b?.points).toBe(2 * 2 + 2);
    expect(b?.streak).toBe("OT1");
  });

  test("before 1999-2000 an overtime loss is a plain loss, and level scores are ties", () => {
    const [a, b] = tally(
      19981999,
      [info(1), info(2)],
      [game(1, 2, 2, 3, "OT"), game(2, 1, 2, 2, "OT")],
      null,
    );
    expect(a).toMatchObject({
      losses: 1,
      otLosses: 0,
      ties: 1,
      points: 1,
      streak: "T1",
      remaining: null,
    });
    expect(b).toMatchObject({ wins: 1, ties: 1, points: 3, rw: 0, row: 1, pace: null });
  });

  test("last ten counts only the latest ten games", () => {
    const games = [
      ...Array.from({ length: 5 }, () => game(1, 2, 0, 1)),
      ...Array.from({ length: 10 }, () => game(1, 2, 1, 0)),
    ];
    const [a] = tally(SEASON, [info(1), info(2)], games, 82);
    expect(a?.lastTen).toEqual({ wins: 10, losses: 0, otLosses: 0, ties: 0 });
    expect(a?.streak).toBe("W10");
  });
});

describe("rank", () => {
  test("points first, then fewer games played", () => {
    const r = rank(
      [
        team(1, { points: 50, gp: 40 }),
        team(2, { points: 52, gp: 42 }),
        team(3, { points: 50, gp: 38 }),
      ],
      [],
      true,
    );
    expect(r).toEqual([
      { teamId: 2, by: null },
      { teamId: 3, by: "points" },
      { teamId: 1, by: "gp" },
    ]);
  });

  test("regulation wins, then regulation plus overtime wins, then wins", () => {
    const base = { points: 50, gp: 40 };
    const r = rank(
      [
        team(1, { ...base, rw: 18, row: 20, wins: 23 }),
        team(2, { ...base, rw: 20, row: 20, wins: 22 }),
        team(3, { ...base, rw: 18, row: 21, wins: 22 }),
        team(4, { ...base, rw: 18, row: 20, wins: 22 }),
      ],
      [],
      true,
    );
    expect(r.map((x) => [x.teamId, x.by])).toEqual([
      [2, null],
      [3, "rw"],
      [1, "row"],
      [4, "wins"],
    ]);
  });

  test("head-to-head leaves out the first game in the city with the extra home game", () => {
    // 1 hosts twice, 2 once. 1 won the first game at home (the odd game), then lost the
    // other two: counted, 2 has 4 of 4 points against 1.
    const games = [game(1, 2, 5, 1), game(2, 1, 3, 2), game(1, 2, 1, 2)];
    expect(Object.fromEntries(headToHead([1, 2], games, true))).toEqual({ 1: 0, 2: 1 });
    const tied = { points: 50, gp: 40, rw: 20, row: 20, wins: 20 };
    const r = rank([team(1, tied), team(2, tied)], games, true);
    expect(r.map((x) => [x.teamId, x.by])).toEqual([
      [2, null],
      [1, "h2h"],
    ]);
  });

  test("three tied clubs use points percentage among themselves", () => {
    const tied = {
      points: 60,
      gp: 50,
      rw: 22,
      row: 25,
      wins: 27,
      goalsFor: 150,
      goalsAgainst: 140,
    };
    // 3 wins all four of its games (two at home, two away, so no odd game).
    const games = [
      game(3, 1, 4, 1),
      game(1, 3, 1, 2),
      game(2, 3, 1, 3),
      game(3, 2, 3, 0),
      game(1, 2, 3, 2),
      game(2, 1, 2, 1, "OT"),
      game(1, 2, 2, 1),
      game(2, 1, 4, 2),
    ];
    const r = rank([team(1, tied), team(2, tied), team(3, tied)], games, true);
    expect(r[0]).toEqual({ teamId: 3, by: null });
    // 1 v 2: two home games each. 1 earned 2 + 1 + 2 + 0 = 5 of 12 points in its six games,
    // 2 earned 0 + 2 + 0 + 2 = 4 of 12.
    expect(r.slice(1)).toEqual([
      { teamId: 1, by: "h2h" },
      { teamId: 2, by: "h2h" },
    ]);
  });

  test("goal differential, goals for, then name", () => {
    const tied = { points: 40, gp: 30, rw: 15, row: 18, wins: 19 };
    const r = rank(
      [
        team(4, { ...tied, goalsFor: 90, goalsAgainst: 80 }),
        team(3, { ...tied, goalsFor: 95, goalsAgainst: 85 }),
        team(2, { ...tied, goalsFor: 80, goalsAgainst: 60 }),
        team(1, { ...tied, goalsFor: 90, goalsAgainst: 80 }),
      ],
      [],
      true,
    );
    expect(r.map((x) => [x.teamId, x.by])).toEqual([
      [2, null],
      [3, "diff"],
      [1, "gf"],
      [4, "name"],
    ]);
  });
});

/** Two conferences (East, West), each with two divisions of five. Team n has 100 - n points. */
function league(remaining: number): StandingsTeam[] {
  const divisions = ["Atlantic", "Metro", "Central", "Pacific"];
  return Array.from({ length: 20 }, (_, i) => {
    const teamId = i + 1;
    const division = divisions[i % 4] ?? "";
    const conference = division === "Atlantic" || division === "Metro" ? "East" : "West";
    return {
      ...team(teamId, { points: 100 - teamId, gp: 82 - remaining, remaining }),
      conference,
      division,
    };
  });
}

describe("picture", () => {
  test("division top three, two wild cards, and the best division winner meets the second", () => {
    const teams = league(10);
    const p = picture(SEASON, teams, []);
    const east = p.wildCard?.[0];
    expect(east?.name).toBe("East");
    // Atlantic: 1, 5, 9, 13, 17. Metro: 2, 6, 10, 14, 18.
    expect(east?.divisions.map((d) => [d.name, d.rows.map((r) => r.teamId)])).toEqual([
      ["Atlantic", [1, 5, 9]],
      ["Metro", [2, 6, 10]],
    ]);
    expect(east?.race.map((r) => r.teamId)).toEqual([13, 14, 17, 18]);
    expect(p.playoffs?.[0]?.outside).toEqual([
      { teamId: 17, pointsBack: 3 },
      { teamId: 18, pointsBack: 4 },
    ]);
    const bracket = p.playoffs?.[0]?.series.map((s) => [
      s.high.seed,
      s.high.teamId,
      s.low.seed,
      s.low.teamId,
    ]);
    expect(bracket).toEqual([
      ["A1", 1, "WC2", 14],
      ["A2", 5, "A3", 9],
      ["M1", 2, "WC1", 13],
      ["M2", 6, "M3", 10],
    ]);
    expect(p.divisions.map((d) => d.name)).toEqual(["Atlantic", "Metro", "Central", "Pacific"]);
    expect(p.conferences.map((c) => c.name)).toEqual(["East", "West"]);
  });

  test("wild cards can both come from one division", () => {
    const teams = league(10).map((t) => (t.teamId === 14 ? { ...t, points: 10 } : t));
    // Move a fifth club into the Atlantic so it has two non-top-three clubs ahead of Metro's.
    const extra = {
      ...team(21, { points: 96, gp: 72, remaining: 10 }),
      conference: "East",
      division: "Atlantic",
    };
    const p = picture(SEASON, [...teams, extra], []);
    expect(p.wildCard?.[0]?.divisions[0]?.rows.map((r) => r.teamId)).toEqual([1, 21, 5]);
    expect(p.wildCard?.[0]?.race.slice(0, 2).map((r) => r.teamId)).toEqual([9, 13]);
  });

  test("seeds use enough letters to tell the divisions apart", () => {
    const teams = league(10).map((t) => ({
      ...t,
      division:
        t.division === "Atlantic" ? "Plains" : t.division === "Metro" ? "Peaks" : t.division,
    }));
    const seeds = picture(SEASON, teams, []).playoffs?.[0]?.series.map((s) => s.high.seed);
    expect(seeds).toEqual(["PL1", "PL2", "PE1", "PE2"]);
  });

  test("no wild cards when the alignment is not two conferences of two divisions", () => {
    const teams = league(10).map((t) => ({ ...t, conference: null }));
    const p = picture(SEASON, teams, []);
    expect(p.wildCard).toBeNull();
    expect(p.playoffs).toBeNull();
    expect(p.divisions).toHaveLength(4);
  });
});

describe("clinches", () => {
  test("marks only what points alone settle", () => {
    const teams = league(2).map((t) =>
      t.teamId === 1 ? { ...t, points: 110 } : t.teamId === 20 ? { ...t, points: 40 } : t,
    );
    const marks = clinches(teams, picture(SEASON, teams, []));
    // Team 1 leads by more than 4 points over everyone else.
    expect(marks.get(1)).toBe("p");
    // Team 20 can reach 44 points; four Pacific rivals and all of the Central are past that.
    expect(marks.get(20)).toBe("e");
    // Team 13 (87, can reach 91) is still in the wild-card race either way.
    expect(marks.get(13)).toBeUndefined();
    // Team 2 (98) can still be tied by Metro's 6 (94 + 4): a playoff spot, not the division.
    expect(marks.get(2)).toBe("x");
  });

  test("a finished season follows the final standings", () => {
    const teams = league(0);
    const marks = clinches(teams, picture(SEASON, teams, []));
    expect([1, 2, 3, 4, 5, 13, 15, 16, 17, 19].map((id) => marks.get(id))).toEqual([
      "p",
      "y",
      "z",
      "y",
      "x",
      "x",
      "x",
      "x",
      "e",
      "e",
    ]);
  });

  test("no marks without the season's games per team", () => {
    const teams = league(5).map((t) => ({ ...t, remaining: null }));
    expect(clinches(teams, picture(SEASON, teams, [])).size).toBe(0);
  });
});
