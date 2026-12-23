"""Analytics marts: per-60 rates, on-ice shares, relative and quality-start stats per season.

One row per player (or team), season and game type, wide, so the API can rank a season's peers
without touching the per-situation NST tables. Counts and ice time come from Natural Stat Trick
where it has the season (2007-08 on), otherwise from the box scores; `source` says which.
Rates are computed here from counts, never averaged, and a zero denominator gives null.

Revision ID: 0018
Revises: 0017
Create Date: 2026-12-23
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0018"
down_revision: str | None = "0017"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def per60(count: str, minutes: str) -> str:
    return f"(60.0 * ({count}) / nullif({minutes}, 0))::float8"


def share(part: str, other: str) -> str:
    """part / (part + other) on a 0-100 scale."""
    return f"(100.0 * ({part}) / nullif(({part}) + ({other}), 0))::float8"


def ratio(part: str, whole: str, scale: str = "1.0") -> str:
    return f"({scale} * ({part}) / nullif({whole}, 0))::float8"


Metrics = dict[str, tuple[str, str]]  # column -> (expression, comment)

# a: NST individual, all situations. e: individual 5v5. p: individual power play.
# o: on-ice 5v5. k: on-ice penalty kill. b: box score totals. tm: the team's own 5v5 totals.
SKATER: Metrics = {
    "gp": ("coalesce(a.gp, b.gp)::int", "Games played."),
    "toi": ("coalesce(a.toi, b.toi_seconds / 60.0)::float8", "Ice time, minutes, all situations."),
    "toi_5v5": ("e.toi", "Ice time at 5v5, minutes."),
    "toi_pp": ("p.toi", "Power-play ice time, minutes."),
    "toi_pk": ("k.toi", "Penalty-kill ice time, minutes."),
    "faceoffs": ("a.faceoffs_won + a.faceoffs_lost", "Faceoffs taken, all situations."),
    "goals_gp": (ratio("coalesce(a.goals, b.goals)", "coalesce(a.gp, b.gp)"), "Goals per game."),
    "assists_gp": (
        ratio("coalesce(a.total_assists, b.assists)", "coalesce(a.gp, b.gp)"),
        "Assists per game.",
    ),
    "points_gp": (
        ratio("coalesce(a.total_points, b.points)", "coalesce(a.gp, b.gp)"),
        "Points per game.",
    ),
    "shots_gp": (
        ratio("coalesce(a.shots, b.shots)", "coalesce(a.gp, b.gp)"),
        "Shots on goal per game.",
    ),
    "sh_pct": (
        ratio("coalesce(a.goals, b.goals)", "coalesce(a.shots, b.shots)", "100.0"),
        "Goals per shot on goal, percent, all situations.",
    ),
    "toi_gp": (
        ratio("coalesce(60 * a.toi, b.toi_seconds)", "coalesce(a.gp, b.gp)"),
        "Ice time per game, seconds.",
    ),
    "goals_60": (per60("e.goals", "e.toi"), "Goals per 60 minutes at 5v5."),
    "primary_assists_60": (per60("e.first_assists", "e.toi"), "Primary assists per 60 at 5v5."),
    "points_60": (per60("e.total_points", "e.toi"), "Points per 60 minutes at 5v5."),
    "pp_points_60": (per60("p.total_points", "p.toi"), "Points per 60 power-play minutes."),
    "shots_60": (per60("e.shots", "e.toi"), "Shots on goal per 60 minutes at 5v5."),
    "ixg_60": (per60("e.ixg", "e.toi"), "Individual expected goals per 60 minutes at 5v5."),
    "ihdcf_60": (per60("e.ihdcf", "e.toi"), "Individual high-danger chances per 60 at 5v5."),
    "goals_above_x": (
        "(a.goals - a.ixg)::float8",
        "Goals minus individual expected goals, all situations.",
    ),
    "cf_pct": (share("o.cf", "o.ca"), "On-ice shot-attempt share at 5v5, percent."),
    "xgf_pct": (share("o.xgf", "o.xga"), "On-ice expected-goal share at 5v5, percent."),
    "hdcf_pct": (share("o.hdcf", "o.hdca"), "On-ice high-danger chance share at 5v5, percent."),
    "gf_pct": (share("o.gf", "o.ga"), "On-ice goal share at 5v5, percent."),
    "xgf_60": (per60("o.xgf", "o.toi"), "On-ice expected goals for per 60 at 5v5."),
    "xga_60": (per60("o.xga", "o.toi"), "On-ice expected goals against per 60 at 5v5."),
    "xgf_rel": (
        f"{share('o.xgf', 'o.xga')} - {share('tm.xgf - o.xgf', 'tm.xga - o.xga')}",
        "On-ice minus off-ice expected-goal share at 5v5, percentage points. Off-ice is the rest"
        " of the team's season, including games missed. Null for players with several teams.",
    ),
    "ozs_pct": (
        share("o.off_zone_starts", "o.def_zone_starts"),
        "Offensive-zone share of non-neutral faceoff starts at 5v5, percent.",
    ),
    "takeaways_60": (per60("a.takeaways", "a.toi"), "Takeaways per 60, all situations."),
    "giveaways_60": (per60("a.giveaways", "a.toi"), "Giveaways per 60, all situations."),
    "hits_60": (per60("a.hits", "a.toi"), "Hits per 60, all situations."),
    "blocks_60": (per60("a.shots_blocked", "a.toi"), "Blocked shots per 60, all situations."),
    "penalty_diff_60": (
        per60("a.penalties_drawn - a.total_penalties", "a.toi"),
        "Penalties drawn minus taken per 60, all situations.",
    ),
    "faceoff_pct": (share("a.faceoffs_won", "a.faceoffs_lost"), "Faceoff win percentage."),
    "pp_toi_gp": (ratio("60 * p.toi", "a.gp"), "Power-play ice time per game, seconds."),
    "pk_toi_gp": (ratio("60 * k.toi", "a.gp"), "Penalty-kill ice time per game, seconds."),
    "pk_xga_60": (per60("k.xga", "k.toi"), "On-ice expected goals against per 60 killing."),
}

SKATER_FROM = """
WITH box AS (
  SELECT s.player_id, s.season_id, s.game_type,
         sum(s.gp)::int AS gp, sum(s.goals)::int AS goals, sum(s.assists)::int AS assists,
         sum(s.points)::int AS points, sum(s.shots)::int AS shots,
         sum(s.toi_seconds)::int AS toi_seconds,
         count(*) AS n_teams, min(s.team_id) AS team_id,
         string_agg(ts.abbrev, ', ' ORDER BY ts.abbrev) AS teams
    FROM mart.skater_season s
    LEFT JOIN nhl.team_season ts ON ts.team_id = s.team_id AND ts.season_id = s.season_id
   GROUP BY s.player_id, s.season_id, s.game_type
), ids AS (
  SELECT player_id, season_id, game_type FROM box
  UNION
  SELECT player_id, season_id, game_type
    FROM nst.skater_season_individual WHERE situation = 'all'
)
SELECT ids.player_id, ids.season_id, ids.game_type,
       CASE WHEN coalesce(pl.position, left(a.position, 1)) = 'D' THEN 'D' ELSE 'F' END
         AS pos_group,
       CASE WHEN a.player_id IS NULL THEN 'nhl' ELSE 'nst' END AS source,
       coalesce(b.teams, replace(a.teams, '.', '')) AS teams,
       {metrics}
  FROM ids
  LEFT JOIN nhl.player pl ON pl.player_id = ids.player_id
  LEFT JOIN box b
    ON (b.player_id, b.season_id, b.game_type) = (ids.player_id, ids.season_id, ids.game_type)
  LEFT JOIN nst.skater_season_individual a
    ON (a.player_id, a.season_id, a.game_type, a.situation)
     = (ids.player_id, ids.season_id, ids.game_type, 'all')
  LEFT JOIN nst.skater_season_individual e
    ON (e.player_id, e.season_id, e.game_type, e.situation)
     = (ids.player_id, ids.season_id, ids.game_type, '5v5')
  LEFT JOIN nst.skater_season_individual p
    ON (p.player_id, p.season_id, p.game_type, p.situation)
     = (ids.player_id, ids.season_id, ids.game_type, 'pp')
  LEFT JOIN nst.skater_season_onice o
    ON (o.player_id, o.season_id, o.game_type, o.situation)
     = (ids.player_id, ids.season_id, ids.game_type, '5v5')
  LEFT JOIN nst.skater_season_onice k
    ON (k.player_id, k.season_id, k.game_type, k.situation)
     = (ids.player_id, ids.season_id, ids.game_type, 'pk')
  LEFT JOIN nst.team_season tm
    ON (tm.team_id, tm.season_id, tm.game_type, tm.situation)
     = (b.team_id, ids.season_id, ids.game_type, '5v5')
   AND b.n_teams = 1 AND o.teams NOT LIKE '%,%'
 WHERE coalesce(pl.position, '') <> 'G'
"""

# a: NST all situations. e: NST 5v5. k: NST penalty kill. b: box score totals. q: start quality.
_SA = "coalesce(a.shots_against, b.shots_against)"
_GA = "coalesce(a.goals_against, b.goals_against)"
_MIN = "coalesce(a.toi, b.toi_seconds / 60.0)"
GOALIE: Metrics = {
    "gp": ("coalesce(a.gp, b.gp)::int", "Games played."),
    "toi": (f"{_MIN}::float8", "Ice time, minutes, all situations."),
    "toi_5v5": ("e.toi", "Ice time at 5v5, minutes."),
    "toi_pk": ("k.toi", "Ice time while the team is short-handed, minutes."),
    "starts": ("q.starts", "Starts with a loaded box score."),
    "sv_pct": (
        ratio("coalesce(a.saves, b.saves)", _SA),
        "Save percentage (0-1), all situations.",
    ),
    "gaa": (per60(_GA, _MIN), "Goals against per 60 minutes."),
    "gsax": ("(a.xg_against - a.goals_against)::float8", "Expected goals against minus goals."),
    "gsax_60": (per60("a.xg_against - a.goals_against", "a.toi"), "GSAx per 60 minutes."),
    "gsaa_60": (per60("a.gsaa", "a.toi"), "Goals saved above average per 60 minutes."),
    "hdsv_pct": (ratio("a.hd_saves", "a.hd_shots_against"), "Save % (0-1), high-danger shots."),
    "mdsv_pct": (ratio("a.md_saves", "a.md_shots_against"), "Save % (0-1), medium-danger shots."),
    "ldsv_pct": (ratio("a.ld_saves", "a.ld_shots_against"), "Save % (0-1), low-danger shots."),
    "sv_pct_5v5": (ratio("e.saves", "e.shots_against"), "Save percentage (0-1) at 5v5."),
    "pksv_pct": (ratio("k.saves", "k.shots_against"), "Save percentage (0-1) short-handed."),
    "quality_start_pct": (
        "CASE WHEN 2 * q.starts >= coalesce(a.gp, b.gp) THEN "
        + ratio("q.quality", "q.starts", "100.0")
        + " END",
        "Share of starts at or above the season's league save percentage (or .885 on 20 or fewer"
        " shots), percent. Null when under half the goalie's games are loaded.",
    ),
    "bad_start_pct": (
        "CASE WHEN 2 * q.starts >= coalesce(a.gp, b.gp) THEN "
        + ratio("q.bad", "q.starts", "100.0")
        + " END",
        "Share of starts with a save percentage below .850, percent.",
    ),
    "shots_against_60": (per60(_SA, _MIN), "Shots against per 60 minutes."),
    "xga_60": (per60("a.xg_against", "a.toi"), "Expected goals against per 60 minutes."),
    "rebounds_60": (per60("a.rebound_attempts_against", "a.toi"), "Rebound attempts against/60."),
}

GOALIE_FROM = """
WITH box AS (
  SELECT s.player_id, s.season_id, s.game_type,
         sum(s.gp)::int AS gp, sum(s.saves)::int AS saves,
         sum(s.shots_against)::int AS shots_against, sum(s.goals_against)::int AS goals_against,
         sum(s.toi_seconds)::int AS toi_seconds,
         string_agg(ts.abbrev, ', ' ORDER BY ts.abbrev) AS teams
    FROM mart.goalie_season s
    LEFT JOIN nhl.team_season ts ON ts.team_id = s.team_id AND ts.season_id = s.season_id
   GROUP BY s.player_id, s.season_id, s.game_type
), league AS (
  SELECT season_id, game_type, sum(saves)::float8 / nullif(sum(shots_against), 0) AS sv
    FROM box GROUP BY season_id, game_type
), q AS (
  SELECT s.player_id, g.season_id, g.game_type,
         count(*)::int AS starts,
         count(*) FILTER (WHERE s.saves >= l.sv * s.shots_against
                             OR (s.shots_against <= 20 AND s.saves >= 0.885 * s.shots_against))
           AS quality,
         count(*) FILTER (WHERE s.saves < 0.85 * s.shots_against) AS bad
    FROM nhl.goalie_game_stats s
    JOIN nhl.game g USING (game_id)
    JOIN league l USING (season_id, game_type)
   WHERE g.game_state IN ('OFF', 'FINAL') AND s.starter AND s.shots_against > 0
   GROUP BY s.player_id, g.season_id, g.game_type
), ids AS (
  SELECT player_id, season_id, game_type FROM box
  UNION
  SELECT player_id, season_id, game_type FROM nst.goalie_season WHERE situation = 'all'
)
SELECT ids.player_id, ids.season_id, ids.game_type,
       'G' AS pos_group,
       CASE WHEN a.player_id IS NULL THEN 'nhl' ELSE 'nst' END AS source,
       coalesce(b.teams, replace(a.teams, '.', '')) AS teams,
       {metrics}
  FROM ids
  LEFT JOIN box b
    ON (b.player_id, b.season_id, b.game_type) = (ids.player_id, ids.season_id, ids.game_type)
  LEFT JOIN q
    ON (q.player_id, q.season_id, q.game_type) = (ids.player_id, ids.season_id, ids.game_type)
  LEFT JOIN nst.goalie_season a
    ON (a.player_id, a.season_id, a.game_type, a.situation)
     = (ids.player_id, ids.season_id, ids.game_type, 'all')
  LEFT JOIN nst.goalie_season e
    ON (e.player_id, e.season_id, e.game_type, e.situation)
     = (ids.player_id, ids.season_id, ids.game_type, '5v5')
  LEFT JOIN nst.goalie_season k
    ON (k.player_id, k.season_id, k.game_type, k.situation)
     = (ids.player_id, ids.season_id, ids.game_type, 'pk')
"""

# e: 5v5. p: power play. k: penalty kill.
TEAM: Metrics = {
    "gp": ("e.gp::int", "Games played."),
    "cf_pct": (share("e.cf", "e.ca"), "Shot-attempt share at 5v5, percent."),
    "xgf_pct": (share("e.xgf", "e.xga"), "Expected-goal share at 5v5, percent."),
    "hdcf_pct": (share("e.hdcf", "e.hdca"), "High-danger chance share at 5v5, percent."),
    "gf_pct": (share("e.gf", "e.ga"), "Goal share at 5v5, percent."),
    "gf_60": (per60("e.gf", "e.toi"), "Goals for per 60 at 5v5."),
    "xgf_60": (per60("e.xgf", "e.toi"), "Expected goals for per 60 at 5v5."),
    "ga_60": (per60("e.ga", "e.toi"), "Goals against per 60 at 5v5."),
    "xga_60": (per60("e.xga", "e.toi"), "Expected goals against per 60 at 5v5."),
    "sh_pct": (ratio("e.gf", "e.sf", "100.0"), "Shooting percentage at 5v5."),
    "sv_pct": (f"1 - {ratio('e.ga', 'e.sa')}", "Save percentage (0-1) at 5v5."),
    "pdo": (
        f"{ratio('e.gf', 'e.sf')} + 1 - {ratio('e.ga', 'e.sa')}",
        "Shooting plus save percentage at 5v5; 1.000 is average.",
    ),
    "pp_gf_60": (per60("p.gf", "p.toi"), "Goals for per 60 power-play minutes."),
    "pp_xgf_60": (per60("p.xgf", "p.toi"), "Expected goals for per 60 power-play minutes."),
    "pk_ga_60": (per60("k.ga", "k.toi"), "Goals against per 60 short-handed minutes."),
    "pk_xga_60": (per60("k.xga", "k.toi"), "Expected goals against per 60 short-handed minutes."),
}

TEAM_FROM = """
SELECT e.team_id, e.season_id, e.game_type,
       {metrics}
  FROM nst.team_season e
  LEFT JOIN nst.team_season p
    ON (p.team_id, p.season_id, p.game_type, p.situation)
     = (e.team_id, e.season_id, e.game_type, 'pp')
  LEFT JOIN nst.team_season k
    ON (k.team_id, k.season_id, k.game_type, k.situation)
     = (e.team_id, e.season_id, e.game_type, 'pk')
 WHERE e.situation = '5v5'
"""

_PLAYER_KEYS = {
    "player_id": "NHL player id.",
    "season_id": "Season.",
    "game_type": "2 regular season, 3 playoffs.",
    "pos_group": "Peer group for percentiles: F, D or G.",
    "source": "Where the counts come from: nst (2007-08 on) or nhl box scores.",
    "teams": "Team tri-codes, e.g. 'CHI, EDM' for a traded player.",
}
_TEAM_KEYS = {k: v for k, v in _PLAYER_KEYS.items() if k in ("season_id", "game_type")} | {
    "team_id": "NHL team id."
}

VIEWS: dict[str, tuple[str, Metrics, dict[str, str], str]] = {
    "skater_analytics": (
        SKATER_FROM,
        SKATER,
        _PLAYER_KEYS,
        "Skater rates and on-ice shares per season and game type. Refreshed by acquire.",
    ),
    "goalie_analytics": (
        GOALIE_FROM,
        GOALIE,
        _PLAYER_KEYS,
        "Goalie rates, danger splits and start quality per season and game type. Refreshed by"
        " acquire.",
    ),
    "team_analytics": (
        TEAM_FROM,
        TEAM,
        _TEAM_KEYS,
        "Team 5v5, power-play and penalty-kill rates per season and game type. Refreshed by"
        " acquire.",
    ),
}


def upgrade() -> None:
    for name, (body, metrics, keys, comment) in VIEWS.items():
        cols = ",\n       ".join(f"{expr} AS {col}" for col, (expr, _) in metrics.items())
        entity = "team_id" if "team_id" in keys else "player_id"
        op.execute(f"CREATE MATERIALIZED VIEW mart.{name} AS {body.replace('{metrics}', cols)}")
        op.execute(f"CREATE UNIQUE INDEX uq_{name} ON mart.{name} (season_id, game_type, {entity})")
        if entity == "player_id":
            op.execute(f"CREATE INDEX ix_{name}_player ON mart.{name} (player_id, game_type)")
        op.execute(f"COMMENT ON MATERIALIZED VIEW mart.{name} IS '{comment}'")
        for col, text in {**keys, **{c: t for c, (_, t) in metrics.items()}}.items():
            escaped = text.replace("'", "''")
            op.execute(f"COMMENT ON COLUMN mart.{name}.{col} IS '{escaped}'")


def downgrade() -> None:
    for name in reversed(list(VIEWS)):
        op.execute(f"DROP MATERIALIZED VIEW mart.{name}")
