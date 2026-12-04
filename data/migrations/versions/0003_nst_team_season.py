"""nst team season: nst schema, nst.team_season, xref.team_alias_unmatched.

Hand-checked autogenerate output.

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-04 15:20:12.558853
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("CREATE SCHEMA IF NOT EXISTS nst")
    op.create_table(
        "team_alias_unmatched",
        sa.Column("source", sa.Text(), nullable=False, comment="Data source, e.g. nst."),
        sa.Column("source_name", sa.Text(), nullable=False, comment="Team name the source used."),
        sa.Column("season_id", sa.Integer(), nullable=False, comment="Season it appeared in."),
        sa.Column(
            "first_seen",
            postgresql.TIMESTAMP(timezone=True),
            nullable=False,
            comment="When the importer first failed to resolve it.",
        ),
        sa.PrimaryKeyConstraint("source", "source_name", "season_id"),
        schema="xref",
        comment="Source team names with no team_alias match. Add aliases, never guess.",
    )
    op.create_table(
        "team_season",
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
            "team_id",
            sa.Integer(),
            nullable=False,
            comment="NHL team id, resolved from the NST team name.",
        ),
        sa.Column("team_name", sa.Text(), nullable=False, comment="Team name as NST shows it."),
        sa.Column("gp", sa.Float(), nullable=True, comment="Games played."),
        sa.Column("toi", sa.Float(), nullable=True, comment="Time on ice in minutes."),
        sa.Column("w", sa.Float(), nullable=True, comment="Wins."),
        sa.Column("l", sa.Float(), nullable=True, comment="Regulation losses."),
        sa.Column("otl", sa.Float(), nullable=True, comment="Overtime and shootout losses."),
        sa.Column("row", sa.Float(), nullable=True, comment="Regulation plus overtime wins."),
        sa.Column("points", sa.Float(), nullable=True, comment="Standings points."),
        sa.Column("point_pct", sa.Float(), nullable=True, comment="Points percentage (0-1)."),
        sa.Column("cf", sa.Float(), nullable=True, comment="Shot attempts (Corsi) for."),
        sa.Column("ca", sa.Float(), nullable=True, comment="Shot attempts (Corsi) against."),
        sa.Column(
            "cf_pct", sa.Float(), nullable=True, comment="Shot attempts (Corsi) for share, percent."
        ),
        sa.Column(
            "ff", sa.Float(), nullable=True, comment="Unblocked shot attempts (Fenwick) for."
        ),
        sa.Column(
            "fa", sa.Float(), nullable=True, comment="Unblocked shot attempts (Fenwick) against."
        ),
        sa.Column(
            "ff_pct",
            sa.Float(),
            nullable=True,
            comment="Unblocked shot attempts (Fenwick) for share, percent.",
        ),
        sa.Column("sf", sa.Float(), nullable=True, comment="Shots on goal for."),
        sa.Column("sa", sa.Float(), nullable=True, comment="Shots on goal against."),
        sa.Column("sf_pct", sa.Float(), nullable=True, comment="Shots on goal for share, percent."),
        sa.Column("gf", sa.Float(), nullable=True, comment="Goals for."),
        sa.Column("ga", sa.Float(), nullable=True, comment="Goals against."),
        sa.Column("gf_pct", sa.Float(), nullable=True, comment="Goals for share, percent."),
        sa.Column("xgf", sa.Float(), nullable=True, comment="Expected goals for."),
        sa.Column("xga", sa.Float(), nullable=True, comment="Expected goals against."),
        sa.Column(
            "xgf_pct", sa.Float(), nullable=True, comment="Expected goals for share, percent."
        ),
        sa.Column("scf", sa.Float(), nullable=True, comment="Scoring chances for."),
        sa.Column("sca", sa.Float(), nullable=True, comment="Scoring chances against."),
        sa.Column(
            "scf_pct", sa.Float(), nullable=True, comment="Scoring chances for share, percent."
        ),
        sa.Column("scsf", sa.Float(), nullable=True, comment="Scoring-chance shots for."),
        sa.Column("scsa", sa.Float(), nullable=True, comment="Scoring-chance shots against."),
        sa.Column(
            "scsf_pct",
            sa.Float(),
            nullable=True,
            comment="Scoring-chance shots for share, percent.",
        ),
        sa.Column("scgf", sa.Float(), nullable=True, comment="Scoring-chance goals for."),
        sa.Column("scga", sa.Float(), nullable=True, comment="Scoring-chance goals against."),
        sa.Column(
            "scgf_pct",
            sa.Float(),
            nullable=True,
            comment="Scoring-chance goals for share, percent.",
        ),
        sa.Column(
            "scsh_pct", sa.Float(), nullable=True, comment="Shooting percentage on scoring chances."
        ),
        sa.Column(
            "scsv_pct",
            sa.Float(),
            nullable=True,
            comment="Save percentage against scoring chances.",
        ),
        sa.Column("hdcf", sa.Float(), nullable=True, comment="High-danger chances for."),
        sa.Column("hdca", sa.Float(), nullable=True, comment="High-danger chances against."),
        sa.Column(
            "hdcf_pct", sa.Float(), nullable=True, comment="High-danger chances for share, percent."
        ),
        sa.Column("hdsf", sa.Float(), nullable=True, comment="High-danger shots for."),
        sa.Column("hdsa", sa.Float(), nullable=True, comment="High-danger shots against."),
        sa.Column(
            "hdsf_pct", sa.Float(), nullable=True, comment="High-danger shots for share, percent."
        ),
        sa.Column("hdgf", sa.Float(), nullable=True, comment="High-danger goals for."),
        sa.Column("hdga", sa.Float(), nullable=True, comment="High-danger goals against."),
        sa.Column(
            "hdgf_pct", sa.Float(), nullable=True, comment="High-danger goals for share, percent."
        ),
        sa.Column(
            "hdsh_pct",
            sa.Float(),
            nullable=True,
            comment="Shooting percentage on high-danger chances.",
        ),
        sa.Column(
            "hdsv_pct",
            sa.Float(),
            nullable=True,
            comment="Save percentage against high-danger chances.",
        ),
        sa.Column("mdcf", sa.Float(), nullable=True, comment="Medium-danger chances for."),
        sa.Column("mdca", sa.Float(), nullable=True, comment="Medium-danger chances against."),
        sa.Column(
            "mdcf_pct",
            sa.Float(),
            nullable=True,
            comment="Medium-danger chances for share, percent.",
        ),
        sa.Column("mdsf", sa.Float(), nullable=True, comment="Medium-danger shots for."),
        sa.Column("mdsa", sa.Float(), nullable=True, comment="Medium-danger shots against."),
        sa.Column(
            "mdsf_pct", sa.Float(), nullable=True, comment="Medium-danger shots for share, percent."
        ),
        sa.Column("mdgf", sa.Float(), nullable=True, comment="Medium-danger goals for."),
        sa.Column("mdga", sa.Float(), nullable=True, comment="Medium-danger goals against."),
        sa.Column(
            "mdgf_pct", sa.Float(), nullable=True, comment="Medium-danger goals for share, percent."
        ),
        sa.Column(
            "mdsh_pct",
            sa.Float(),
            nullable=True,
            comment="Shooting percentage on medium-danger chances.",
        ),
        sa.Column(
            "mdsv_pct",
            sa.Float(),
            nullable=True,
            comment="Save percentage against medium-danger chances.",
        ),
        sa.Column("ldcf", sa.Float(), nullable=True, comment="Low-danger chances for."),
        sa.Column("ldca", sa.Float(), nullable=True, comment="Low-danger chances against."),
        sa.Column(
            "ldcf_pct", sa.Float(), nullable=True, comment="Low-danger chances for share, percent."
        ),
        sa.Column("ldsf", sa.Float(), nullable=True, comment="Low-danger shots for."),
        sa.Column("ldsa", sa.Float(), nullable=True, comment="Low-danger shots against."),
        sa.Column(
            "ldsf_pct", sa.Float(), nullable=True, comment="Low-danger shots for share, percent."
        ),
        sa.Column("ldgf", sa.Float(), nullable=True, comment="Low-danger goals for."),
        sa.Column("ldga", sa.Float(), nullable=True, comment="Low-danger goals against."),
        sa.Column(
            "ldgf_pct", sa.Float(), nullable=True, comment="Low-danger goals for share, percent."
        ),
        sa.Column(
            "ldsh_pct",
            sa.Float(),
            nullable=True,
            comment="Shooting percentage on low-danger chances.",
        ),
        sa.Column(
            "ldsv_pct",
            sa.Float(),
            nullable=True,
            comment="Save percentage against low-danger chances.",
        ),
        sa.Column("sh_pct", sa.Float(), nullable=True, comment="Shooting percentage."),
        sa.Column("sv_pct", sa.Float(), nullable=True, comment="Save percentage."),
        sa.Column(
            "pdo",
            sa.Float(),
            nullable=True,
            comment="PDO: shooting percentage plus save percentage (1.000 = average).",
        ),
        sa.ForeignKeyConstraint(
            ["team_id"],
            ["nhl.team.team_id"],
        ),
        sa.PrimaryKeyConstraint("season_id", "game_type", "situation", "team_id"),
        schema="nst",
        comment="NST team season totals (counts, score=all, both venues) per situation.",
    )
    op.create_index(
        op.f("ix_nst_team_season_team_id"), "team_season", ["team_id"], unique=False, schema="nst"
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_nst_team_season_team_id"), table_name="team_season", schema="nst")
    op.drop_table("team_season", schema="nst")
    op.drop_table("team_alias_unmatched", schema="xref")
    op.execute("DROP SCHEMA IF EXISTS nst CASCADE")
