/** Response shapes for /games (calendars and game review). No imports, so the web app can use
 * them. */

export interface GameSide {
  teamId: number;
  name: string;
  /** Tri-code that season. */
  abbrev: string | null;
  /** Final goals; null until the game is final. */
  score: number | null;
}

/** A skater's or goalie's line in one game, for the player calendar. */
export type PlayerGameLine =
  | {
      kind: "skater";
      goals: number;
      assists: number;
      points: number;
      plusMinus: number;
      shots: number;
      pim: number;
      toi: number | null;
    }
  | {
      kind: "goalie";
      decision: string | null;
      shotsAgainst: number;
      saves: number;
      goalsAgainst: number;
      toi: number | null;
    };

export type GameResult = "W" | "L" | "OTL" | "T";

export interface CalendarGame {
  gameId: number;
  /** Local game date, YYYY-MM-DD. */
  date: string;
  /** ISO time, when scheduled. */
  startTimeUtc: string | null;
  /** 2 regular season, 3 playoffs. */
  gameType: number;
  /** NHL gameState: FUT, LIVE, OFF, FINAL, PPD... */
  state: string;
  /** REG, OT or SO once final. */
  lastPeriodType: string | null;
  home: GameSide;
  away: GameSide;
  /** The team the calendar follows in this game (the player's team on a player calendar). */
  teamId: number;
  /** Result for teamId; null until final. */
  result: GameResult | null;
  /** Box score stats are loaded for this game. */
  loaded: boolean;
  /** Player calendars only: the player's line, null if they did not play (or it isn't loaded). */
  line?: PlayerGameLine | null;
}

export interface GameCalendar {
  kind: "team" | "player";
  id: number;
  name: string;
  /** Seasons with games, newest first. */
  seasons: number[];
  /** The season shown; null when there are no games at all. */
  seasonId: number | null;
  label: string | null;
  games: CalendarGame[];
}

export interface GamePlayerRef {
  playerId: number;
  name: string;
  /** Season total after this event (goals or assists), when the NHL sends it. */
  total: number | null;
}

export type Strength = "EV" | "PP" | "SH" | "EN";

export interface GoalEvent {
  period: string;
  /** Elapsed time in the period, seconds. */
  time: number;
  teamId: number;
  scorer: GamePlayerRef | null;
  assists: GamePlayerRef[];
  strength: Strength | null;
  shotType: string | null;
  homeScore: number | null;
  awayScore: number | null;
}

export interface PenaltyEvent {
  period: string;
  time: number;
  teamId: number | null;
  player: GamePlayerRef | null;
  drawnBy: GamePlayerRef | null;
  /** e.g. "hooking". */
  infraction: string | null;
  minutes: number | null;
}

export interface ShootoutAttempt {
  teamId: number | null;
  shooter: GamePlayerRef | null;
  scored: boolean;
}

/** One shot for the rink map, normalised so the home team shoots right and the away team left.
 * x from -100 to 100 ft, y from -42.5 to 42.5 ft. */
export interface ShotPoint {
  teamId: number;
  x: number;
  y: number;
  kind: "goal" | "shot" | "miss";
  period: string;
  time: number;
  shooter: string | null;
}

export interface PeriodLine {
  period: string;
  home: { goals: number; shots: number };
  away: { goals: number; shots: number };
}

export interface TeamStatLine {
  label: string;
  home: number | null;
  away: number | null;
  /** "pct" values are 0-1. */
  format?: "pct";
}

export interface GameSkater {
  playerId: number;
  name: string;
  position: string | null;
  goals: number;
  assists: number;
  points: number;
  plusMinus: number;
  pim: number;
  shots: number;
  hits: number | null;
  blocks: number | null;
  faceoffPct: number | null;
  toi: number | null;
  shifts: number | null;
}

export interface GameGoalie {
  playerId: number;
  name: string;
  starter: boolean | null;
  decision: string | null;
  shotsAgainst: number;
  saves: number;
  goalsAgainst: number;
  svPct: number | null;
  toi: number | null;
}

export interface GameDetail {
  gameId: number;
  seasonId: number;
  label: string;
  gameType: number;
  date: string;
  startTimeUtc: string | null;
  state: string;
  lastPeriodType: string | null;
  venue: string | null;
  specialEvent: string | null;
  home: GameSide;
  away: GameSide;
  /** Which parts of the game have been loaded so far. */
  loaded: { boxscore: boolean; plays: boolean; shifts: boolean };
  periods: PeriodLine[];
  teamStats: TeamStatLine[];
  goals: GoalEvent[];
  penalties: PenaltyEvent[];
  shootout: ShootoutAttempt[];
  shots: ShotPoint[];
  skaters: { home: GameSkater[]; away: GameSkater[] };
  goalies: { home: GameGoalie[]; away: GameGoalie[] };
}
