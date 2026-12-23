/** Response shapes for /seasons, /teams and /players. No imports, so the web app can use them. */

export interface SeasonSummary {
  seasonId: number;
  label: string;
  teams: number;
  /** Final regular-season games loaded so far. */
  gamesLoaded: number;
  /** Scheduled regular-season games per team, when known. */
  gamesPerTeam: number | null;
}

export interface StandingRow {
  teamId: number;
  name: string;
  abbrev: string | null;
  conference: string | null;
  division: string | null;
  gp: number;
  wins: number;
  losses: number;
  otLosses: number;
  ties: number;
  points: number;
  goalsFor: number;
  goalsAgainst: number;
}

export interface SkaterLeader {
  playerId: number;
  name: string;
  teams: string;
  gp: number;
  goals: number;
  assists: number;
  points: number;
}

export interface GoalieLeader {
  playerId: number;
  name: string;
  teams: string;
  gp: number;
  wins: number;
  svPct: number | null;
  gaa: number | null;
}

export interface SeasonDetail {
  seasonId: number;
  label: string;
  gameType: number;
  standings: StandingRow[];
  pointsLeaders: SkaterLeader[];
  goalieLeaders: GoalieLeader[];
}

export interface TeamSummary {
  teamId: number;
  name: string;
  /** Tri-code in the team's latest season. */
  abbrev: string | null;
  firstSeason: number | null;
  lastSeason: number | null;
}

export interface TeamSeasonRecord {
  seasonId: number;
  label: string;
  abbrev: string | null;
  division: string | null;
  gp: number;
  wins: number;
  losses: number;
  otLosses: number;
  ties: number;
  points: number;
  goalsFor: number;
  goalsAgainst: number;
}

export interface TeamDetail {
  teamId: number;
  name: string;
  gameType: number;
  seasons: TeamSeasonRecord[];
}

export interface RosterSkater {
  playerId: number;
  name: string;
  position: string | null;
  gp: number;
  goals: number;
  assists: number;
  points: number;
  plusMinus: number;
  pim: number;
  shots: number;
  toiPerGame: number | null;
}

export interface RosterGoalie {
  playerId: number;
  name: string;
  gp: number;
  wins: number;
  losses: number;
  otLosses: number;
  shutouts: number;
  svPct: number | null;
  gaa: number | null;
}

export interface TeamRoster {
  teamId: number;
  name: string;
  seasonId: number;
  label: string;
  gameType: number;
  record: TeamSeasonRecord | null;
  skaters: RosterSkater[];
  goalies: RosterGoalie[];
}

export interface PlayerHit {
  playerId: number;
  name: string;
  position: string | null;
  /** Latest season with games loaded, and that season's team tri-codes. */
  lastSeason: number | null;
  teams: string | null;
}

export interface PlayerSkaterSeason {
  seasonId: number;
  label: string;
  teams: string;
  gp: number;
  goals: number;
  assists: number;
  points: number;
  /** Points scaled to a league average of 6 goals a game; null while the season is loading. */
  adjPoints: number | null;
  plusMinus: number;
  pim: number;
  shots: number;
  ppGoals: number;
  toiPerGame: number | null;
  /** Total ice time in seconds, for exact career averages; null before ice time was kept. */
  toi: number | null;
}

export interface PlayerGoalieSeason {
  seasonId: number;
  label: string;
  teams: string;
  gp: number;
  wins: number;
  losses: number;
  otLosses: number;
  shutouts: number;
  svPct: number | null;
  gaa: number | null;
  /** Raw counts behind svPct and gaa, so career rates can be computed exactly. */
  saves: number;
  shotsAgainst: number;
  goalsAgainst: number;
  toi: number | null;
}

/** Natural Stat Trick season row for a skater (on-ice and individual), 2007-08 on. */
export interface NstSkaterRow {
  seasonId: number;
  label: string;
  situation: string;
  teams: string;
  gp: number | null;
  toi: number | null;
  cfPct: number | null;
  xgfPct: number | null;
  hdcfPct: number | null;
  gfPct: number | null;
  pdo: number | null;
  offZoneStartPct: number | null;
  ixg: number | null;
  icf: number | null;
}

/** Natural Stat Trick season row for a goalie, 2007-08 on. */
export interface NstGoalieRow {
  seasonId: number;
  label: string;
  situation: string;
  teams: string;
  gp: number | null;
  toi: number | null;
  /** Save percentages are 0-1 here, unlike the 0-100 shares in skater rows. */
  svPct: number | null;
  gsaa: number | null;
  hdsvPct: number | null;
  xgAgainst: number | null;
}

export interface PlayerBase {
  playerId: number;
  name: string;
  position: string | null;
  shootsCatches: string | null;
  birthDate: string | null;
  heightCm: number | null;
  weightKg: number | null;
  gameType: number;
}

export type PlayerDetail =
  | (PlayerBase & { kind: "skater"; seasons: PlayerSkaterSeason[]; nst: NstSkaterRow[] })
  | (PlayerBase & { kind: "goalie"; seasons: PlayerGoalieSeason[]; nst: NstGoalieRow[] });

/** Kinds of custom image in the asset store (docs/design/custom-assets.md). */
export type AssetKind = "team" | "player";

/** GET /assets: ids that have a custom image. */
export interface AssetIndex {
  team: number[];
  player: number[];
  /**
   * Current version of each image, keyed by id. It changes whenever the image is replaced, so
   * `GET /assets/{kind}/{id}?v={version}` can be cached for good.
   */
  versions: Record<AssetKind, Record<string, string>>;
}

export interface MissingAsset {
  id: number;
  name: string;
  /** Team tri-code in its latest season, or the player's position. */
  code: string | null;
  firstSeason: number | null;
  lastSeason: number | null;
}

/** GET /assets/missing: subjects still without a custom image, for a generator to work through. */
export interface MissingAssets {
  kind: AssetKind;
  total: number;
  items: MissingAsset[];
}

/** Win-loss line, e.g. home or last-10 record. */
export interface WinLoss {
  wins: number;
  losses: number;
  otLosses: number;
  ties: number;
}

/** The NHL tie-breaking step that put a team below the team listed just above it. */
export type TiebreakKey = "points" | "gp" | "rw" | "row" | "wins" | "h2h" | "diff" | "gf" | "name";

/**
 * Clinched or eliminated, as of the games loaded: p Presidents' Trophy, z conference,
 * y division, x playoff spot, e eliminated.
 */
export type Clinch = "p" | "z" | "y" | "x" | "e";

export interface StandingsTeam {
  teamId: number;
  name: string;
  abbrev: string | null;
  conference: string | null;
  division: string | null;
  gp: number;
  wins: number;
  losses: number;
  otLosses: number;
  ties: number;
  points: number;
  /** Points / (2 x games played), 3 decimals; null before a game. */
  pointsPct: number | null;
  /** Regulation wins. */
  rw: number;
  /** Regulation plus overtime wins (no shootout wins). */
  row: number;
  shootoutWins: number;
  shootoutLosses: number;
  goalsFor: number;
  goalsAgainst: number;
  home: WinLoss;
  away: WinLoss;
  lastTen: WinLoss;
  /** "W3", "L1", "OT2", "T1"; null before a game. */
  streak: string | null;
  /** Games left, when the season's games per team are known. */
  remaining: number | null;
  /** Points at the current rate over a full season. */
  pace: number | null;
  clinch: Clinch | null;
}

/** One team's place in an ordered group; `by` names the step that split it from the team above. */
export interface Ranked {
  teamId: number;
  by: TiebreakKey | null;
}

export interface StandingsGroup {
  name: string;
  rows: Ranked[];
}

export interface PlayoffSeed {
  teamId: number;
  /** "A1", "A2", "WC1"... with the division's first letter. */
  seed: string;
}

export interface PlayoffConference {
  name: string;
  /** Round-one series, top of the bracket first: the higher seed has home ice. */
  series: { high: PlayoffSeed; low: PlayoffSeed }[];
  /** First teams outside, with points behind the last wild card. */
  outside: { teamId: number; pointsBack: number }[];
}

export interface StandingsResponse {
  /** null when no regular-season game is loaded yet. */
  seasonId: number | null;
  label: string | null;
  /** Seasons with standings, newest first. */
  seasons: { seasonId: number; label: string }[];
  gamesPerTeam: number | null;
  /** Date of the last game counted. */
  through: string | null;
  /** Every team has played its full schedule. */
  complete: boolean;
  /** OT and shootout losses earn a point (from 1999-2000). */
  otLossPoint: boolean;
  /** Teams in league order. */
  teams: StandingsTeam[];
  league: Ranked[];
  /** Empty while conference and division alignment is not loaded. */
  conferences: (StandingsGroup & { divisions: StandingsGroup[] })[];
  /** Divisions in league order of their leaders, also for seasons without conferences. */
  divisions: StandingsGroup[];
  /** Division top three and the wild-card race per conference; null when the season's
   * alignment is not two conferences of two divisions. */
  wildCard: { name: string; divisions: StandingsGroup[]; race: Ranked[] }[] | null;
  /** If the playoffs started today, in the current format; null when wildCard is. */
  playoffs: PlayoffConference[] | null;
  /** The season used another playoff format, so the bracket is "as if". */
  playoffsHypothetical: boolean;
}
