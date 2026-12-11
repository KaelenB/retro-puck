"""mart schema: season totals the API reads (skaters, goalies, team records).

Materialized views over the per-game tables, each with a unique index so the acquire loop can
REFRESH ... CONCURRENTLY without blocking readers.

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-11
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0007"
down_revision: str | None = "0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

FINAL = "g.game_state IN ('OFF', 'FINAL') AND g.game_type IN (2, 3)"

SKATER_SEASON = f"""
CREATE MATERIALIZED VIEW mart.skater_season AS
SELECT s.player_id,
       g.season_id,
       g.game_type,
       s.team_id,
       count(*)::int AS gp,
       coalesce(sum(s.goals), 0)::int AS goals,
       coalesce(sum(s.assists), 0)::int AS assists,
       coalesce(sum(s.points), 0)::int AS points,
       coalesce(sum(s.plus_minus), 0)::int AS plus_minus,
       coalesce(sum(s.pim), 0)::int AS pim,
       coalesce(sum(s.shots), 0)::int AS shots,
       sum(s.hits)::int AS hits,
       sum(s.blocks)::int AS blocks,
       coalesce(sum(s.pp_goals), 0)::int AS pp_goals,
       sum(s.toi_seconds)::int AS toi_seconds
  FROM nhl.skater_game_stats s
  JOIN nhl.game g USING (game_id)
 WHERE {FINAL}
 GROUP BY s.player_id, g.season_id, g.game_type, s.team_id
"""

GOALIE_SEASON = f"""
CREATE MATERIALIZED VIEW mart.goalie_season AS
SELECT s.player_id,
       g.season_id,
       g.game_type,
       s.team_id,
       count(*)::int AS gp,
       count(*) FILTER (WHERE s.starter)::int AS starts,
       count(*) FILTER (WHERE s.decision = 'W')::int AS wins,
       count(*) FILTER (WHERE s.decision = 'L')::int AS losses,
       count(*) FILTER (WHERE s.decision = 'O')::int AS ot_losses,
       count(*) FILTER (WHERE s.decision = 'W' AND s.goals_against = 0 AND s.starter)::int
         AS shutouts,
       coalesce(sum(s.shots_against), 0)::int AS shots_against,
       coalesce(sum(s.saves), 0)::int AS saves,
       coalesce(sum(s.goals_against), 0)::int AS goals_against,
       sum(s.toi_seconds)::int AS toi_seconds
  FROM nhl.goalie_game_stats s
  JOIN nhl.game g USING (game_id)
 WHERE {FINAL}
 GROUP BY s.player_id, g.season_id, g.game_type, s.team_id
"""

# One row per team and final game, then summed. OT/SO losses earn a point from 1999-2000 on;
# before that they are plain losses. Equal scores are ties (pre-2005 regular season).
TEAM_SEASON = f"""
CREATE MATERIALIZED VIEW mart.team_season AS
WITH side AS (
  SELECT g.season_id, g.game_type, g.home_team_id AS team_id,
         g.home_score AS gf, g.away_score AS ga, g.last_period_type
    FROM nhl.game g WHERE {FINAL} AND g.home_score IS NOT NULL
  UNION ALL
  SELECT g.season_id, g.game_type, g.away_team_id,
         g.away_score, g.home_score, g.last_period_type
    FROM nhl.game g WHERE {FINAL} AND g.home_score IS NOT NULL
), result AS (
  SELECT *,
         CASE
           WHEN gf > ga THEN 'W'
           WHEN gf = ga THEN 'T'
           WHEN game_type = 2 AND season_id >= 19992000 AND last_period_type IN ('OT', 'SO')
             THEN 'OTL'
           ELSE 'L'
         END AS r
    FROM side
)
SELECT team_id,
       season_id,
       game_type,
       count(*)::int AS gp,
       count(*) FILTER (WHERE r = 'W')::int AS wins,
       count(*) FILTER (WHERE r = 'L')::int AS losses,
       count(*) FILTER (WHERE r = 'OTL')::int AS ot_losses,
       count(*) FILTER (WHERE r = 'T')::int AS ties,
       (2 * count(*) FILTER (WHERE r = 'W') + count(*) FILTER (WHERE r IN ('OTL', 'T')))::int
         AS points,
       sum(gf)::int AS goals_for,
       sum(ga)::int AS goals_against
  FROM result
 GROUP BY team_id, season_id, game_type
"""

VIEWS = {
    "skater_season": (
        SKATER_SEASON,
        ["player_id", "season_id", "game_type", "team_id"],
        "Skater totals per player, season, game type and team (traded players: one row "
        "per team). Refreshed by acquire.",
    ),
    "goalie_season": (
        GOALIE_SEASON,
        ["player_id", "season_id", "game_type", "team_id"],
        "Goalie totals per player, season, game type and team. Refreshed by acquire.",
    ),
    "team_season": (
        TEAM_SEASON,
        ["team_id", "season_id", "game_type"],
        "Team records per season and game type from final games: W, L, OTL (point from "
        "1999-2000), T, points, goals. Refreshed by acquire.",
    ),
}


def upgrade() -> None:
    op.execute("CREATE SCHEMA IF NOT EXISTS mart")
    for name, (ddl, key, comment) in VIEWS.items():
        op.execute(ddl)
        op.execute(f"CREATE UNIQUE INDEX uq_{name} ON mart.{name} ({', '.join(key)})")
        op.execute(f"COMMENT ON MATERIALIZED VIEW mart.{name} IS '{comment}'")
    op.execute("CREATE INDEX ix_skater_season_season ON mart.skater_season (season_id, game_type)")
    op.execute("CREATE INDEX ix_goalie_season_season ON mart.goalie_season (season_id, game_type)")
    op.execute("CREATE INDEX ix_team_season_season ON mart.team_season (season_id, game_type)")
    # Name search on the player page.
    op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")
    op.execute(
        "CREATE INDEX ix_player_name_trgm ON nhl.player "
        "USING gin ((first_name || ' ' || last_name) gin_trgm_ops)"
    )


def downgrade() -> None:
    op.execute("DROP INDEX nhl.ix_player_name_trgm")
    for name in reversed(list(VIEWS)):
        op.execute(f"DROP MATERIALIZED VIEW mart.{name}")
    op.execute("DROP SCHEMA mart")
