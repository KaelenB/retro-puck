/**
 * Leaderboards: the category catalog and the /leaders response shapes. No imports, so the web
 * app reads the same catalog (labels, formats, which way is best) as the API ranks by.
 */

/** Who is ranked: skaters, goalies or team seasons. */
export type LeaderScope = "skaters" | "goalies" | "teams";

/**
 * What one row covers. `season`: one season (all teams, or one team's players). `career`: a
 * player's totals over every season with one team (franchise leaders). `single`: one row per
 * season with one team (franchise single-season records).
 */
export type LeaderSpan = "season" | "career" | "single";

/**
 * How a value is shown, matching web/src/stats/format.ts: `count` "1,234", `signed` "+3",
 * `signed1` "+3.4", `signed2` "-0.12", `rate` ".915" (0-1 fraction), `pct` "52.3" (0-100), `perGame` "2.87", `dec1` "12.4",
 * `dec3` "1.012", `toi` "21:43" (seconds).
 */
export type LeaderFormat =
  "count" | "signed" | "signed1" | "signed2" | "rate" | "pct" | "perGame" | "dec1" | "dec3" | "toi";

export interface LeaderCategory {
  key: string;
  /** Card title, "Power-play goals". */
  label: string;
  /** Column header, "PPG". */
  abbr: string;
  /** Header tooltip: what the abbreviation stands for, with its situation if any. */
  title: string;
  format: LeaderFormat;
  /** Lower is better (GAA, goals against per game). */
  ascending?: boolean;
  /** A rate: only rows with at least the minimum games played qualify. */
  qualified?: boolean;
  /**
   * A second qualifier: a line value (e.g. `faceoffs`) that must reach a quarter of the
   * largest one in the scope, so three faceoffs won of three don't lead.
   */
  basis?: string;
  /** `nst`: Natural Stat Trick season tables, only for one full season (no team split). */
  source: "nhl" | "nst";
}

const nhl = (
  key: string,
  label: string,
  abbr: string,
  title: string,
  format: LeaderFormat,
  extra: Partial<LeaderCategory> = {},
): LeaderCategory => ({ key, label, abbr, title, format, source: "nhl", ...extra });

const nst = (
  key: string,
  label: string,
  abbr: string,
  title: string,
  format: LeaderFormat,
  extra: Partial<LeaderCategory> = {},
): LeaderCategory => ({ key, label, abbr, title, format, source: "nst", ...extra });

/** Categories in card order. The first is the default for a scope. */
export const LEADER_CATEGORIES: Record<LeaderScope, readonly LeaderCategory[]> = {
  skaters: [
    nhl("points", "Points", "P", "Points", "count"),
    nhl("goals", "Goals", "G", "Goals", "count"),
    nhl("assists", "Assists", "A", "Assists", "count"),
    nhl("pointsPerGame", "Points per game", "P/GP", "Points per game played", "perGame", {
      qualified: true,
    }),
    nhl("goalsPerGame", "Goals per game", "G/GP", "Goals per game played", "perGame", {
      qualified: true,
    }),
    nhl("plusMinus", "Plus/minus", "+/-", "Plus/minus", "signed"),
    nhl("ppGoals", "Power-play goals", "PPG", "Power-play goals", "count"),
    nhl("shots", "Shots", "S", "Shots on goal", "count"),
    nhl("shootingPct", "Shooting %", "SH%", "Shooting percentage: goals per shot on goal", "pct", {
      qualified: true,
    }),
    nhl("toiPerGame", "Ice time per game", "TOI/GP", "Ice time per game played", "toi", {
      qualified: true,
    }),
    nhl("hits", "Hits", "HIT", "Hits", "count"),
    nhl("blocks", "Blocked shots", "BLK", "Blocked shots", "count"),
    nhl("pim", "Penalty minutes", "PIM", "Penalty minutes", "count"),
    nst("ixg", "Expected goals", "ixG", "Individual expected goals, all situations", "dec1"),
    nst("cfPct", "Shot-attempt share", "CF%", "On-ice shot attempts for share, 5v5", "pct", {
      qualified: true,
    }),
    nst("xgfPct", "Expected-goal share", "xGF%", "On-ice expected goals for share, 5v5", "pct", {
      qualified: true,
    }),
    nst(
      "hdcfPct",
      "High-danger share",
      "HDCF%",
      "On-ice high-danger chances for share, 5v5",
      "pct",
      { qualified: true },
    ),
    nst(
      "xgfRel",
      "Relative to team",
      "xGF% Rel",
      "On-ice expected-goal share minus the team's share the rest of the season, 5v5",
      "signed1",
      {
        qualified: true,
      },
    ),
    nst("points60", "Points per 60", "P/60", "Points per 60 minutes, 5v5", "perGame", {
      qualified: true,
    }),
    nst(
      "goalsAboveX",
      "Goals above expected",
      "G-ixG",
      "Goals minus individual expected goals, all situations",
      "signed1",
    ),
    nst("faceoffPct", "Faceoff %", "FO%", "Faceoff win percentage, all situations", "pct", {
      qualified: true,
      basis: "faceoffs",
    }),
    nst("takeaways", "Takeaways", "TK", "Takeaways, all situations", "count"),
    nst("penaltiesDrawn", "Penalties drawn", "PD", "Penalties drawn, all situations", "count"),
  ],
  goalies: [
    nhl("wins", "Wins", "W", "Wins", "count"),
    nhl("svPct", "Save %", "SV%", "Save percentage", "rate", { qualified: true }),
    nhl("gaa", "Goals against average", "GAA", "Goals against per 60 minutes", "perGame", {
      qualified: true,
      ascending: true,
    }),
    nhl("shutouts", "Shutouts", "SO", "Shutouts", "count"),
    nhl("gp", "Games played", "GP", "Games played", "count"),
    nhl("starts", "Starts", "GS", "Games started", "count"),
    nhl("saves", "Saves", "SV", "Saves", "count"),
    nst(
      "gsaa",
      "Goals saved above average",
      "GSAA",
      "Goals saved above average, all situations",
      "dec1",
    ),
    nst(
      "gsax",
      "Goals saved above expected",
      "GSAx",
      "Expected goals against minus goals against, all situations",
      "dec1",
    ),
    nst(
      "hdsvPct",
      "High-danger save %",
      "HDSV%",
      "Save percentage on high-danger shots, all situations",
      "rate",
      {
        qualified: true,
      },
    ),
    nst(
      "qualityStartPct",
      "Quality starts",
      "QS%",
      "Share of starts at or above the league save percentage (or .885 on 20 or fewer shots)",
      "pct",
      { qualified: true },
    ),
  ],
  teams: [
    nhl("pointPct", "Points %", "P%", "Points percentage: points over points available", "rate"),
    nhl("points", "Points", "PTS", "Points", "count"),
    nhl("wins", "Wins", "W", "Wins", "count"),
    nhl("goalsForPerGame", "Goals for per game", "GF/GP", "Goals for per game played", "perGame"),
    nhl(
      "goalsAgainstPerGame",
      "Goals against per game",
      "GA/GP",
      "Goals against per game played",
      "perGame",
      {
        ascending: true,
      },
    ),
    nhl("goalDiff", "Goal differential", "DIFF", "Goals for minus goals against", "signed"),
    nst("cfPct", "Shot-attempt share", "CF%", "Shot attempts for share, 5v5", "pct"),
    nst("xgfPct", "Expected-goal share", "xGF%", "Expected goals for share, 5v5", "pct"),
    nst("hdcfPct", "High-danger share", "HDCF%", "High-danger chances for share, 5v5", "pct"),
    nst("shPct", "Shooting %", "SH%", "Shooting percentage, 5v5", "pct"),
    nst("svPct", "Save %", "SV%", "Save percentage, 5v5", "rate"),
    nst("pdo", "PDO", "PDO", "Shooting % plus save %, 5v5 (1.000 is average)", "dec3"),
    nst(
      "ppGf60",
      "Power-play goals per 60",
      "PP GF/60",
      "Goals for per 60 power-play minutes",
      "perGame",
    ),
    nst(
      "pkGa60",
      "Penalty-kill goals per 60",
      "PK GA/60",
      "Goals against per 60 short-handed minutes",
      "perGame",
      {
        ascending: true,
      },
    ),
  ],
};

/** One ranked thing: a player (over a season, a career with a team, or one season) or a team. */
export interface LeaderLine {
  /** Player id, or team id for the teams scope. */
  id: number;
  name: string;
  /** Team abbreviation(s) for the span, "EDM" or "CHI, EDM". */
  teams: string | null;
  /** Set when a row is one season: teams, and the `single` span. */
  seasonId: number | null;
  /** Skaters: C, L, R or D. */
  position: string | null;
  gp: number;
  /** Every category of the scope; null where the data is missing (e.g. no NST row). */
  values: Record<string, number | null>;
}

export interface LeaderEntry {
  /** Shared by ties: 1, 2, 2, 4. */
  rank: number;
  line: LeaderLine;
}

/** What was asked, echoed back with the qualifying minimum that was applied. */
export interface LeaderQuery {
  scope: LeaderScope;
  span: LeaderSpan;
  seasonId: number | null;
  teamId: number | null;
  gameType: number;
  /** Skaters: "F" or "D", or null for all. */
  position: "F" | "D" | null;
  /** Games played needed to qualify for a rate category. */
  minGp: number;
}

/** GET /leaders/:scope: the top rows of every category that has data. */
export interface LeaderBoards extends LeaderQuery {
  boards: { key: string; rows: LeaderEntry[] }[];
}

/** GET /leaders/:scope/:stat: one category, ranked, every column. */
export interface LeaderTable extends LeaderQuery {
  stat: string;
  /** Rows that qualify, before the limit. */
  total: number;
  rows: LeaderEntry[];
  /** Categories with any data in this scope, for the table's columns. */
  columns: string[];
}
