"""nst player season tables: skater individual, skater on-ice and goalie.

Hand-checked autogenerate output.

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-08 09:08:31.076535
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0005"
down_revision: str | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:

    op.create_table(
        "goalie_season",
        sa.Column(
            "season_id", sa.Integer(), autoincrement=False, nullable=False, comment="Season."
        ),
        sa.Column(
            "game_type", sa.SmallInteger(), nullable=False, comment="2 regular season, 3 playoffs."
        ),
        sa.Column(
            "situation", sa.Text(), nullable=False, comment="NST sit, e.g. 5v5, all, pp, 5v4."
        ),
        sa.Column(
            "player_id",
            sa.Integer(),
            autoincrement=False,
            nullable=False,
            comment="NHL player id, from NST's playerid link. No FK: may precede the NHL import.",
        ),
        sa.Column("player_name", sa.Text(), nullable=False, comment="Player name as NST shows it."),
        sa.Column(
            "teams",
            sa.Text(),
            nullable=False,
            comment="NST team code(s); traded players list every team, e.g. 'CHI, EDM'.",
        ),
        sa.Column("gp", sa.Float(), nullable=True, comment="Games played."),
        sa.Column("toi", sa.Float(), nullable=True, comment="Time on ice in minutes."),
        sa.Column("shots_against", sa.Float(), nullable=True, comment="Shots against."),
        sa.Column("saves", sa.Float(), nullable=True, comment="Saves."),
        sa.Column("goals_against", sa.Float(), nullable=True, comment="Goals against."),
        sa.Column("sv_pct", sa.Float(), nullable=True, comment="Save percentage."),
        sa.Column("gaa", sa.Float(), nullable=True, comment="Goals-against average."),
        sa.Column("gsaa", sa.Float(), nullable=True, comment="Goals saved above average."),
        sa.Column("xg_against", sa.Float(), nullable=True, comment="Expected goals against."),
        sa.Column(
            "hd_shots_against", sa.Float(), nullable=True, comment="High-danger shots against."
        ),
        sa.Column("hd_saves", sa.Float(), nullable=True, comment="High-danger saves."),
        sa.Column(
            "hd_goals_against", sa.Float(), nullable=True, comment="High-danger goals against."
        ),
        sa.Column(
            "hdsv_pct",
            sa.Float(),
            nullable=True,
            comment="Save percentage against high-danger chances.",
        ),
        sa.Column("hdgaa", sa.Float(), nullable=True, comment="High-danger goals-against average."),
        sa.Column(
            "hdgsaa", sa.Float(), nullable=True, comment="High-danger goals saved above average."
        ),
        sa.Column(
            "md_shots_against", sa.Float(), nullable=True, comment="Medium-danger shots against."
        ),
        sa.Column("md_saves", sa.Float(), nullable=True, comment="Medium-danger saves."),
        sa.Column(
            "md_goals_against", sa.Float(), nullable=True, comment="Medium-danger goals against."
        ),
        sa.Column(
            "mdsv_pct",
            sa.Float(),
            nullable=True,
            comment="Save percentage against medium-danger chances.",
        ),
        sa.Column(
            "mdgaa", sa.Float(), nullable=True, comment="Medium-danger goals-against average."
        ),
        sa.Column(
            "mdgsaa", sa.Float(), nullable=True, comment="Medium-danger goals saved above average."
        ),
        sa.Column(
            "ld_shots_against", sa.Float(), nullable=True, comment="Low-danger shots against."
        ),
        sa.Column("ld_saves", sa.Float(), nullable=True, comment="Low-danger saves."),
        sa.Column(
            "ld_goals_against", sa.Float(), nullable=True, comment="Low-danger goals against."
        ),
        sa.Column(
            "ldsv_pct",
            sa.Float(),
            nullable=True,
            comment="Save percentage against low-danger chances.",
        ),
        sa.Column("ldgaa", sa.Float(), nullable=True, comment="Low-danger goals-against average."),
        sa.Column(
            "ldgsaa", sa.Float(), nullable=True, comment="Low-danger goals saved above average."
        ),
        sa.Column(
            "rush_attempts_against", sa.Float(), nullable=True, comment="Rush attempts against."
        ),
        sa.Column(
            "rebound_attempts_against",
            sa.Float(),
            nullable=True,
            comment="Rebound attempts against.",
        ),
        sa.Column(
            "avg_shot_distance",
            sa.Float(),
            nullable=True,
            comment="Average shot distance against, in feet.",
        ),
        sa.Column(
            "avg_goal_distance",
            sa.Float(),
            nullable=True,
            comment="Average goal distance against, in feet.",
        ),
        sa.PrimaryKeyConstraint("season_id", "game_type", "situation", "player_id"),
        schema="nst",
        comment="NST goalie season totals (counts) per situation. Traded goalies: one row.",
    )
    op.create_index(
        op.f("ix_nst_goalie_season_player_id"),
        "goalie_season",
        ["player_id"],
        unique=False,
        schema="nst",
    )
    op.create_table(
        "skater_season_individual",
        sa.Column(
            "season_id", sa.Integer(), autoincrement=False, nullable=False, comment="Season."
        ),
        sa.Column(
            "game_type", sa.SmallInteger(), nullable=False, comment="2 regular season, 3 playoffs."
        ),
        sa.Column(
            "situation", sa.Text(), nullable=False, comment="NST sit, e.g. 5v5, all, pp, 5v4."
        ),
        sa.Column(
            "player_id",
            sa.Integer(),
            autoincrement=False,
            nullable=False,
            comment="NHL player id, from NST's playerid link. No FK: may precede the NHL import.",
        ),
        sa.Column("player_name", sa.Text(), nullable=False, comment="Player name as NST shows it."),
        sa.Column(
            "teams",
            sa.Text(),
            nullable=False,
            comment="NST team code(s); traded players list every team, e.g. 'CHI, EDM'.",
        ),
        sa.Column(
            "position",
            sa.Text(),
            nullable=True,
            comment="Position(s) as NST shows them, e.g. C, D.",
        ),
        sa.Column("gp", sa.Float(), nullable=True, comment="Games played."),
        sa.Column("toi", sa.Float(), nullable=True, comment="Time on ice in minutes."),
        sa.Column("goals", sa.Float(), nullable=True, comment="Goals."),
        sa.Column("total_assists", sa.Float(), nullable=True, comment="Assists."),
        sa.Column("first_assists", sa.Float(), nullable=True, comment="Primary assists."),
        sa.Column("second_assists", sa.Float(), nullable=True, comment="Secondary assists."),
        sa.Column("total_points", sa.Float(), nullable=True, comment="Points."),
        sa.Column(
            "ipp",
            sa.Float(),
            nullable=True,
            comment="Individual points percentage: share of on-ice goals with a point.",
        ),
        sa.Column("shots", sa.Float(), nullable=True, comment="Shots on goal."),
        sa.Column("sh_pct", sa.Float(), nullable=True, comment="Shooting percentage."),
        sa.Column("ixg", sa.Float(), nullable=True, comment="Individual expected goals."),
        sa.Column("icf", sa.Float(), nullable=True, comment="Individual shot attempts."),
        sa.Column("iff", sa.Float(), nullable=True, comment="Individual unblocked shot attempts."),
        sa.Column("iscf", sa.Float(), nullable=True, comment="Individual scoring chances."),
        sa.Column("ihdcf", sa.Float(), nullable=True, comment="Individual high-danger chances."),
        sa.Column("rush_attempts", sa.Float(), nullable=True, comment="Rush shot attempts."),
        sa.Column("rebounds_created", sa.Float(), nullable=True, comment="Rebounds created."),
        sa.Column("pim", sa.Float(), nullable=True, comment="Penalty minutes."),
        sa.Column("total_penalties", sa.Float(), nullable=True, comment="Penalties taken."),
        sa.Column("minor", sa.Float(), nullable=True, comment="Minor penalties."),
        sa.Column("major", sa.Float(), nullable=True, comment="Major penalties."),
        sa.Column("misconduct", sa.Float(), nullable=True, comment="Misconduct penalties."),
        sa.Column("penalties_drawn", sa.Float(), nullable=True, comment="Penalties drawn."),
        sa.Column("giveaways", sa.Float(), nullable=True, comment="Giveaways."),
        sa.Column("takeaways", sa.Float(), nullable=True, comment="Takeaways."),
        sa.Column("hits", sa.Float(), nullable=True, comment="Hits."),
        sa.Column("hits_taken", sa.Float(), nullable=True, comment="Hits taken."),
        sa.Column("shots_blocked", sa.Float(), nullable=True, comment="Shots blocked."),
        sa.Column("faceoffs_won", sa.Float(), nullable=True, comment="Faceoffs won."),
        sa.Column("faceoffs_lost", sa.Float(), nullable=True, comment="Faceoffs lost."),
        sa.Column("faceoffs_pct", sa.Float(), nullable=True, comment="Faceoff win percentage."),
        sa.PrimaryKeyConstraint("season_id", "game_type", "situation", "player_id"),
        schema="nst",
        comment="NST skater individual season totals per situation; traded players get one row.",
    )
    op.create_index(
        op.f("ix_nst_skater_season_individual_player_id"),
        "skater_season_individual",
        ["player_id"],
        unique=False,
        schema="nst",
    )
    op.create_table(
        "skater_season_onice",
        sa.Column(
            "season_id", sa.Integer(), autoincrement=False, nullable=False, comment="Season."
        ),
        sa.Column(
            "game_type", sa.SmallInteger(), nullable=False, comment="2 regular season, 3 playoffs."
        ),
        sa.Column(
            "situation", sa.Text(), nullable=False, comment="NST sit, e.g. 5v5, all, pp, 5v4."
        ),
        sa.Column(
            "player_id",
            sa.Integer(),
            autoincrement=False,
            nullable=False,
            comment="NHL player id, from NST's playerid link. No FK: may precede the NHL import.",
        ),
        sa.Column("player_name", sa.Text(), nullable=False, comment="Player name as NST shows it."),
        sa.Column(
            "teams",
            sa.Text(),
            nullable=False,
            comment="NST team code(s); traded players list every team, e.g. 'CHI, EDM'.",
        ),
        sa.Column(
            "position",
            sa.Text(),
            nullable=True,
            comment="Position(s) as NST shows them, e.g. C, D.",
        ),
        sa.Column("gp", sa.Float(), nullable=True, comment="Games played."),
        sa.Column("toi", sa.Float(), nullable=True, comment="Time on ice in minutes."),
        sa.Column("cf", sa.Float(), nullable=True, comment="On ice: shot attempts (Corsi) for."),
        sa.Column(
            "ca", sa.Float(), nullable=True, comment="On ice: shot attempts (Corsi) against."
        ),
        sa.Column(
            "cf_pct",
            sa.Float(),
            nullable=True,
            comment="On ice: shot attempts (Corsi) for share, percent.",
        ),
        sa.Column(
            "ff",
            sa.Float(),
            nullable=True,
            comment="On ice: unblocked shot attempts (Fenwick) for.",
        ),
        sa.Column(
            "fa",
            sa.Float(),
            nullable=True,
            comment="On ice: unblocked shot attempts (Fenwick) against.",
        ),
        sa.Column(
            "ff_pct",
            sa.Float(),
            nullable=True,
            comment="On ice: unblocked shot attempts (Fenwick) for share, percent.",
        ),
        sa.Column("sf", sa.Float(), nullable=True, comment="On ice: shots on goal for."),
        sa.Column("sa", sa.Float(), nullable=True, comment="On ice: shots on goal against."),
        sa.Column(
            "sf_pct", sa.Float(), nullable=True, comment="On ice: shots on goal for share, percent."
        ),
        sa.Column("gf", sa.Float(), nullable=True, comment="On ice: goals for."),
        sa.Column("ga", sa.Float(), nullable=True, comment="On ice: goals against."),
        sa.Column("gf_pct", sa.Float(), nullable=True, comment="On ice: goals for share, percent."),
        sa.Column("xgf", sa.Float(), nullable=True, comment="On ice: expected goals for."),
        sa.Column("xga", sa.Float(), nullable=True, comment="On ice: expected goals against."),
        sa.Column(
            "xgf_pct",
            sa.Float(),
            nullable=True,
            comment="On ice: expected goals for share, percent.",
        ),
        sa.Column("scf", sa.Float(), nullable=True, comment="On ice: scoring chances for."),
        sa.Column("sca", sa.Float(), nullable=True, comment="On ice: scoring chances against."),
        sa.Column(
            "scf_pct",
            sa.Float(),
            nullable=True,
            comment="On ice: scoring chances for share, percent.",
        ),
        sa.Column("hdcf", sa.Float(), nullable=True, comment="On ice: high-danger chances for."),
        sa.Column(
            "hdca", sa.Float(), nullable=True, comment="On ice: high-danger chances against."
        ),
        sa.Column(
            "hdcf_pct",
            sa.Float(),
            nullable=True,
            comment="On ice: high-danger chances for share, percent.",
        ),
        sa.Column("hdgf", sa.Float(), nullable=True, comment="On ice: high-danger goals for."),
        sa.Column("hdga", sa.Float(), nullable=True, comment="On ice: high-danger goals against."),
        sa.Column(
            "hdgf_pct",
            sa.Float(),
            nullable=True,
            comment="On ice: high-danger goals for share, percent.",
        ),
        sa.Column("mdcf", sa.Float(), nullable=True, comment="On ice: medium-danger chances for."),
        sa.Column(
            "mdca", sa.Float(), nullable=True, comment="On ice: medium-danger chances against."
        ),
        sa.Column(
            "mdcf_pct",
            sa.Float(),
            nullable=True,
            comment="On ice: medium-danger chances for share, percent.",
        ),
        sa.Column("mdgf", sa.Float(), nullable=True, comment="On ice: medium-danger goals for."),
        sa.Column(
            "mdga", sa.Float(), nullable=True, comment="On ice: medium-danger goals against."
        ),
        sa.Column(
            "mdgf_pct",
            sa.Float(),
            nullable=True,
            comment="On ice: medium-danger goals for share, percent.",
        ),
        sa.Column("ldcf", sa.Float(), nullable=True, comment="On ice: low-danger chances for."),
        sa.Column("ldca", sa.Float(), nullable=True, comment="On ice: low-danger chances against."),
        sa.Column(
            "ldcf_pct",
            sa.Float(),
            nullable=True,
            comment="On ice: low-danger chances for share, percent.",
        ),
        sa.Column("ldgf", sa.Float(), nullable=True, comment="On ice: low-danger goals for."),
        sa.Column("ldga", sa.Float(), nullable=True, comment="On ice: low-danger goals against."),
        sa.Column(
            "ldgf_pct",
            sa.Float(),
            nullable=True,
            comment="On ice: low-danger goals for share, percent.",
        ),
        sa.Column(
            "on_ice_sh_pct", sa.Float(), nullable=True, comment="On-ice shooting percentage."
        ),
        sa.Column("on_ice_sv_pct", sa.Float(), nullable=True, comment="On-ice save percentage."),
        sa.Column(
            "pdo",
            sa.Float(),
            nullable=True,
            comment="PDO: shooting percentage plus save percentage (1.000 = average).",
        ),
        sa.Column(
            "off_zone_starts",
            sa.Float(),
            nullable=True,
            comment="Shifts started in the offensive zone.",
        ),
        sa.Column(
            "neu_zone_starts",
            sa.Float(),
            nullable=True,
            comment="Shifts started in the neutral zone.",
        ),
        sa.Column(
            "def_zone_starts",
            sa.Float(),
            nullable=True,
            comment="Shifts started in the defensive zone.",
        ),
        sa.Column(
            "on_the_fly_starts", sa.Float(), nullable=True, comment="Shifts started on the fly."
        ),
        sa.Column(
            "off_zone_start_pct",
            sa.Float(),
            nullable=True,
            comment="Offensive-zone start percentage.",
        ),
        sa.Column(
            "off_zone_faceoffs",
            sa.Float(),
            nullable=True,
            comment="On-ice offensive-zone faceoffs.",
        ),
        sa.Column(
            "neu_zone_faceoffs", sa.Float(), nullable=True, comment="On-ice neutral-zone faceoffs."
        ),
        sa.Column(
            "def_zone_faceoffs",
            sa.Float(),
            nullable=True,
            comment="On-ice defensive-zone faceoffs.",
        ),
        sa.Column(
            "off_zone_faceoff_pct",
            sa.Float(),
            nullable=True,
            comment="Offensive-zone faceoff percentage.",
        ),
        sa.PrimaryKeyConstraint("season_id", "game_type", "situation", "player_id"),
        schema="nst",
        comment="NST skater on-ice season totals per situation; traded players get one row.",
    )
    op.create_index(
        op.f("ix_nst_skater_season_onice_player_id"),
        "skater_season_onice",
        ["player_id"],
        unique=False,
        schema="nst",
    )


def downgrade() -> None:

    op.drop_index(
        op.f("ix_nst_skater_season_onice_player_id"), table_name="skater_season_onice", schema="nst"
    )
    op.drop_table("skater_season_onice", schema="nst")
    op.drop_index(
        op.f("ix_nst_skater_season_individual_player_id"),
        table_name="skater_season_individual",
        schema="nst",
    )
    op.drop_table("skater_season_individual", schema="nst")
    op.drop_index(op.f("ix_nst_goalie_season_player_id"), table_name="goalie_season", schema="nst")
    op.drop_table("goalie_season", schema="nst")
