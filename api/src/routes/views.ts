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
