"""Count only goalies who played in mart.goalie_season: the box score also lists the unused
backup, with 0:00 and no shots.

Revision ID: 0016
Revises: 0015
Create Date: 2026-12-23
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0016"
down_revision: str | None = "0015"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# A goalie used only in a shootout has 0:00 but can take the decision. Unknown ice time counts
# as played: a goalie listed without any stats has no row at all.
PLAYED = (
    " AND (s.toi_seconds IS NULL OR s.toi_seconds > 0 OR s.shots_against > 0"
    " OR s.decision IS NOT NULL)"
)


def _create(played: str, comment: str) -> None:
    op.execute("DROP MATERIALIZED VIEW mart.goalie_season")
    op.execute(
        f"""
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
 WHERE g.game_state IN ('OFF', 'FINAL') AND g.game_type IN (2, 3){played}
 GROUP BY s.player_id, g.season_id, g.game_type, s.team_id
"""
    )
    op.execute(
        "CREATE UNIQUE INDEX uq_goalie_season "
        "ON mart.goalie_season (player_id, season_id, game_type, team_id)"
    )
    op.execute("CREATE INDEX ix_goalie_season_season ON mart.goalie_season (season_id, game_type)")
    op.execute(f"COMMENT ON MATERIALIZED VIEW mart.goalie_season IS '{comment}'")


def upgrade() -> None:
    _create(
        PLAYED,
        "Goalie totals per player, season, game type and team, from games the goalie played in. "
        "Refreshed by acquire.",
    )


def downgrade() -> None:
    _create("", "Goalie totals per player, season, game type and team. Refreshed by acquire.")
