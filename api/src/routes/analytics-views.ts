/**
 * Analytics: the metric catalog (labels, formats, groups, which way is better) and the response
 * shapes for percentiles. No imports but types, so the web app reads the same catalog.
 */
import type { LeaderFormat } from "./leader-views.ts";

export type AnalyticsScope = "skaters" | "goalies" | "teams";

/** Peers a player is ranked against: forwards, defensemen or goalies. */
export type PeerGroup = "F" | "D" | "G";

/** The workload column that decides who has enough of a sample for a metric. */
export type Workload = "gp" | "toi" | "toi_5v5" | "toi_pp" | "toi_pk" | "faceoffs" | "starts";

export interface Metric {
  /** Column of the scope's mart.*_analytics view, and the key in every response. */
  key: string;
  label: string;
  abbr: string;
  /** Plain-language meaning, with the situation. */
  title: string;
  format: LeaderFormat;
  /** Lower is better. */
  ascending?: boolean;
  /** Context, not quality (zone starts, shots faced): ranked but never coloured good or bad. */
  neutral?: boolean;
  /** Players need a quarter of the most of this among their peers; teams always qualify. */
  min?: Workload;
}

export interface MetricGroup {
  name: string;
  metrics: readonly Metric[];
}

type Extra = Pick<Metric, "ascending" | "neutral">;
const m = (
  key: string,
  label: string,
  abbr: string,
  title: string,
  format: LeaderFormat,
  min?: Workload,
  extra: Extra = {},
): Metric => ({ key, label, abbr, title, format, ...(min === undefined ? {} : { min }), ...extra });

const LOW = { ascending: true } as const;
const CONTEXT = { neutral: true } as const;

/** Metrics by scope, grouped in display order. */
export const METRIC_GROUPS: Record<AnalyticsScope, readonly MetricGroup[]> = {
  skaters: [
    {
      name: "Scoring",
      metrics: [
        m(
          "points_gp",
          "Points per game",
          "P/GP",
          "Points per game, all situations",
          "perGame",
          "gp",
        ),
        m("goals_60", "Goals / 60", "G/60", "Goals per 60 minutes at 5v5", "perGame", "toi_5v5"),
        m(
          "primary_assists_60",
          "Primary assists / 60",
          "A1/60",
          "First assists per 60 minutes at 5v5",
          "perGame",
          "toi_5v5",
        ),
        m("points_60", "Points / 60", "P/60", "Points per 60 minutes at 5v5", "perGame", "toi_5v5"),
        m(
          "pp_points_60",
          "Power-play points / 60",
          "PPP/60",
          "Points per 60 minutes on the power play",
          "perGame",
          "toi_pp",
        ),
      ],
    },
    {
      name: "Shooting",
      metrics: [
        m("shots_gp", "Shots per game", "S/GP", "Shots on goal per game", "perGame", "gp"),
        m(
          "ixg_60",
          "Expected goals / 60",
          "ixG/60",
          "Individual expected goals per 60 minutes at 5v5: how many shots, and how good",
          "perGame",
          "toi_5v5",
        ),
        m(
          "ihdcf_60",
          "High-danger chances / 60",
          "iHDCF/60",
          "Individual high-danger chances per 60 minutes at 5v5",
          "perGame",
          "toi_5v5",
        ),
        m(
          "goals_above_x",
          "Goals above expected",
          "G-ixG",
          "Goals minus individual expected goals, all situations: finishing, plus some luck",
          "signed1",
          "toi",
        ),
        m("sh_pct", "Shooting %", "SH%", "Goals per shot on goal, all situations", "pct", "toi"),
      ],
    },
    {
      name: "Play driving",
      metrics: [
        m(
          "cf_pct",
          "Shot-attempt share",
          "CF%",
          "On-ice shot-attempt share at 5v5",
          "pct",
          "toi_5v5",
        ),
        m(
          "xgf_pct",
          "Expected-goal share",
          "xGF%",
          "On-ice expected-goal share at 5v5",
          "pct",
          "toi_5v5",
        ),
        m(
          "xgf_rel",
          "Relative to team",
          "xGF% Rel",
          "On-ice expected-goal share minus the team's share the rest of the season, at 5v5",
          "signed1",
          "toi_5v5",
        ),
        m(
          "xgf_60",
          "On-ice offense",
          "xGF/60",
          "Team expected goals for per 60 minutes with the player on the ice at 5v5",
          "perGame",
          "toi_5v5",
        ),
        m(
          "xga_60",
          "On-ice defense",
          "xGA/60",
          "Team expected goals against per 60 minutes with the player on the ice at 5v5; lower is better",
          "perGame",
          "toi_5v5",
          LOW,
        ),
      ],
    },
    {
      name: "Puck and body",
      metrics: [
        m(
          "takeaways_60",
          "Takeaways / 60",
          "TK/60",
          "Takeaways per 60 minutes, all situations",
          "perGame",
          "toi",
        ),
        m(
          "giveaways_60",
          "Giveaways / 60",
          "GV/60",
          "Giveaways per 60 minutes, all situations; lower is better",
          "perGame",
          "toi",
          LOW,
        ),
        m(
          "hits_60",
          "Hits / 60",
          "HIT/60",
          "Hits per 60 minutes, all situations",
          "perGame",
          "toi",
        ),
        m(
          "blocks_60",
          "Blocks / 60",
          "BLK/60",
          "Blocked shots per 60 minutes, all situations",
          "perGame",
          "toi",
        ),
        m(
          "penalty_diff_60",
          "Penalty balance / 60",
          "PEN±/60",
          "Penalties drawn minus penalties taken per 60 minutes",
          "signed2",
          "toi",
        ),
        m("faceoff_pct", "Faceoff %", "FO%", "Faceoff win percentage", "pct", "faceoffs"),
      ],
    },
    {
      name: "Role",
      metrics: [
        m("toi_gp", "Ice time per game", "TOI/GP", "Ice time per game", "toi", "gp", CONTEXT),
        m(
          "pp_toi_gp",
          "Power-play time",
          "PP/GP",
          "Power-play ice time per game",
          "toi",
          "gp",
          CONTEXT,
        ),
        m(
          "pk_toi_gp",
          "Penalty-kill time",
          "PK/GP",
          "Penalty-kill ice time per game",
          "toi",
          "gp",
          CONTEXT,
        ),
        m(
          "ozs_pct",
          "Offensive-zone starts",
          "OZS%",
          "Offensive-zone share of offensive and defensive faceoff starts at 5v5",
          "pct",
          "toi_5v5",
          CONTEXT,
        ),
        m(
          "pk_xga_60",
          "Penalty-kill defense",
          "PK xGA/60",
          "On-ice expected goals against per 60 minutes killing penalties; lower is better",
          "perGame",
          "toi_pk",
          LOW,
        ),
      ],
    },
  ],
  goalies: [
    {
      name: "Results",
      metrics: [
        m("sv_pct", "Save %", "SV%", "Save percentage, all situations", "rate", "toi"),
        m(
          "gaa",
          "Goals against average",
          "GAA",
          "Goals against per 60 minutes",
          "perGame",
          "toi",
          LOW,
        ),
        m(
          "gsax_60",
          "Saved above expected / 60",
          "GSAx/60",
          "Expected goals against minus goals against, per 60 minutes: shot difficulty taken into account",
          "signed2",
          "toi",
        ),
        m(
          "gsaa_60",
          "Saved above average / 60",
          "GSAA/60",
          "Goals saved compared with an average goalie facing the same shots, per 60 minutes",
          "signed2",
          "toi",
        ),
      ],
    },
    {
      name: "By shot danger",
      metrics: [
        m(
          "hdsv_pct",
          "High danger",
          "HDSV%",
          "Save percentage on high-danger shots",
          "rate",
          "toi",
        ),
        m(
          "mdsv_pct",
          "Medium danger",
          "MDSV%",
          "Save percentage on medium-danger shots",
          "rate",
          "toi",
        ),
        m("ldsv_pct", "Low danger", "LDSV%", "Save percentage on low-danger shots", "rate", "toi"),
        m("sv_pct_5v5", "At 5v5", "5v5 SV%", "Save percentage at 5v5", "rate", "toi_5v5"),
        m("pksv_pct", "Short-handed", "PK SV%", "Save percentage short-handed", "rate", "toi_pk"),
      ],
    },
    {
      name: "Consistency",
      metrics: [
        m(
          "quality_start_pct",
          "Quality starts",
          "QS%",
          "Share of starts at or above the league save percentage that season (or .885 on 20 or fewer shots)",
          "pct",
          "starts",
        ),
        m(
          "bad_start_pct",
          "Really bad starts",
          "RBS%",
          "Share of starts with a save percentage below .850; lower is better",
          "pct",
          "starts",
          LOW,
        ),
        m(
          "rebounds_60",
          "Rebounds / 60",
          "REB/60",
          "Rebound attempts against per 60 minutes; lower is better",
          "perGame",
          "toi",
          LOW,
        ),
      ],
    },
    {
      name: "Workload",
      metrics: [
        m(
          "shots_against_60",
          "Shots faced / 60",
          "SA/60",
          "Shots against per 60 minutes",
          "dec1",
          "toi",
          CONTEXT,
        ),
        m(
          "xga_60",
          "Expected goals faced / 60",
          "xGA/60",
          "Expected goals against per 60 minutes: how hard the workload was",
          "perGame",
          "toi",
          CONTEXT,
        ),
      ],
    },
  ],
  teams: [
    {
      name: "5v5 control",
      metrics: [
        m("cf_pct", "Shot-attempt share", "CF%", "Shot-attempt share at 5v5", "pct"),
        m("xgf_pct", "Expected-goal share", "xGF%", "Expected-goal share at 5v5", "pct"),
        m("hdcf_pct", "High-danger share", "HDCF%", "High-danger chance share at 5v5", "pct"),
        m("gf_pct", "Goal share", "GF%", "Goal share at 5v5", "pct"),
      ],
    },
    {
      name: "5v5 offense and defense",
      metrics: [
        m(
          "xgf_60",
          "Expected goals for / 60",
          "xGF/60",
          "Expected goals for per 60 at 5v5",
          "perGame",
        ),
        m("gf_60", "Goals for / 60", "GF/60", "Goals for per 60 at 5v5", "perGame"),
        m(
          "xga_60",
          "Expected goals against / 60",
          "xGA/60",
          "Expected goals against per 60 at 5v5; lower is better",
          "perGame",
          undefined,
          LOW,
        ),
        m(
          "ga_60",
          "Goals against / 60",
          "GA/60",
          "Goals against per 60 at 5v5; lower is better",
          "perGame",
          undefined,
          LOW,
        ),
      ],
    },
    {
      name: "Special teams",
      metrics: [
        m(
          "pp_gf_60",
          "Power-play goals / 60",
          "PP GF/60",
          "Goals for per 60 power-play minutes",
          "perGame",
        ),
        m(
          "pp_xgf_60",
          "Power-play expected / 60",
          "PP xGF/60",
          "Expected goals for per 60 power-play minutes",
          "perGame",
        ),
        m(
          "pk_ga_60",
          "Penalty-kill goals against / 60",
          "PK GA/60",
          "Goals against per 60 short-handed minutes; lower is better",
          "perGame",
          undefined,
          LOW,
        ),
        m(
          "pk_xga_60",
          "Penalty-kill expected against / 60",
          "PK xGA/60",
          "Expected goals against per 60 short-handed minutes; lower is better",
          "perGame",
          undefined,
          LOW,
        ),
      ],
    },
    {
      name: "Finish, saves and luck",
      metrics: [
        m("sh_pct", "Shooting %", "SH%", "Shooting percentage at 5v5", "pct"),
        m("sv_pct", "Save %", "SV%", "Save percentage at 5v5", "rate"),
        m(
          "pdo",
          "PDO",
          "PDO",
          "Shooting plus save percentage at 5v5. Tends to drift back to 1.000, so a high one is often luck",
          "dec3",
          undefined,
          CONTEXT,
        ),
      ],
    },
  ],
};

/** Every metric of a scope, in display order. */
export function metricsOf(scope: AnalyticsScope): Metric[] {
  return METRIC_GROUPS[scope].flatMap((g) => g.metrics);
}

export function metricOf(scope: AnalyticsScope, key: string): Metric | undefined {
  return metricsOf(scope).find((x) => x.key === key);
}

/** One value and where it stands among qualified peers; standing is null without a sample. */
export interface Standing {
  value: number;
  /** 1-99, higher is always better (or, for neutral metrics, simply more). */
  pct: number | null;
  /** 1 is best; ties share a rank. */
  rank: number | null;
  /** Qualified peers, including this one. */
  of: number | null;
}

export type Standings = Record<string, Standing>;

export interface PercentileSeason {
  seasonId: number;
  label: string;
  teams: string | null;
  gp: number;
  /** Only metrics with a value are present. */
  metrics: Standings;
}

/** GET /players/:id/percentiles: each season against that season's peers, oldest first. */
export interface PlayerPercentiles {
  playerId: number;
  scope: "skaters" | "goalies";
  group: PeerGroup;
  gameType: number;
  seasons: PercentileSeason[];
}

export interface AnalyticsRow {
  id: number;
  name: string;
  /** Tri-codes: the team's own, or a player's. */
  teams: string | null;
  group: PeerGroup | null;
  gp: number;
  metrics: Standings;
}

/** GET /analytics/:scope/:season: every player or team of one season. */
export interface AnalyticsTable {
  scope: AnalyticsScope;
  seasonId: number;
  label: string;
  gameType: number;
  rows: AnalyticsRow[];
}
