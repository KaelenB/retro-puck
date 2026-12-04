"""core schema: raw payloads, NHL core entities, xrefs, coverage.

Hand-checked autogenerate output; schemas are created/dropped explicitly.

Revision ID: 0001
Revises:
Create Date: 2026-12-04 14:26:49.448104
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

SCHEMAS = ("raw", "nhl", "xref", "coverage")

revision: str = "0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    for schema in SCHEMAS:
        op.execute(f"CREATE SCHEMA IF NOT EXISTS {schema}")
    op.create_table(
        "franchise",
        sa.Column(
            "franchise_id",
            sa.Integer(),
            autoincrement=False,
            nullable=False,
            comment="NHL franchise id.",
        ),
        sa.Column("full_name", sa.Text(), nullable=False, comment="Current franchise name."),
        sa.PrimaryKeyConstraint("franchise_id"),
        schema="nhl",
        comment="Franchises; persist across relocations and renames.",
    )
    op.create_table(
        "play_event",
        sa.Column(
            "game_id",
            sa.Integer(),
            autoincrement=False,
            nullable=False,
            comment="Game (partition key).",
        ),
        sa.Column(
            "event_id",
            sa.Integer(),
            autoincrement=False,
            nullable=False,
            comment="NHL eventId, unique within a game.",
        ),
        sa.Column(
            "sort_order", sa.Integer(), nullable=False, comment="NHL sortOrder within the game."
        ),
        sa.Column(
            "period",
            sa.SmallInteger(),
            nullable=False,
            comment="Period number (5 = shootout in REG).",
        ),
        sa.Column("period_type", sa.Text(), nullable=False, comment="REG, OT or SO."),
        sa.Column(
            "time_in_period_s", sa.Integer(), nullable=False, comment="Elapsed seconds in period."
        ),
        sa.Column(
            "situation_code",
            sa.CHAR(length=4),
            nullable=True,
            comment="NHL situationCode: away goalie, away skaters, home skaters, home goalie.",
        ),
        sa.Column(
            "type_desc", sa.Text(), nullable=False, comment="Event type, e.g. shot-on-goal, goal."
        ),
        sa.Column(
            "x",
            sa.SmallInteger(),
            nullable=True,
            comment="X coordinate in feet; null when not recorded.",
        ),
        sa.Column(
            "y",
            sa.SmallInteger(),
            nullable=True,
            comment="Y coordinate in feet; null when not recorded.",
        ),
        sa.Column(
            "zone",
            sa.CHAR(length=1),
            nullable=True,
            comment="O, D or N relative to the event owner.",
        ),
        sa.Column(
            "event_owner_team_id",
            sa.Integer(),
            nullable=True,
            comment="Team credited with the event.",
        ),
        sa.Column(
            "player_1_id",
            sa.Integer(),
            nullable=True,
            comment="Primary player (shooter, scorer, hitter, winner).",
        ),
        sa.Column(
            "player_2_id",
            sa.Integer(),
            nullable=True,
            comment="Secondary player (assist 1, hittee, loser).",
        ),
        sa.Column(
            "player_3_id", sa.Integer(), nullable=True, comment="Tertiary player (assist 2)."
        ),
        sa.Column(
            "goalie_id", sa.Integer(), nullable=True, comment="Goalie in net for shot events."
        ),
        sa.Column(
            "shot_type", sa.Text(), nullable=True, comment="Shot type, e.g. wrist, snap, slap."
        ),
        sa.Column(
            "details",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=True,
            comment="Remaining event details as received.",
        ),
        sa.PrimaryKeyConstraint("game_id", "event_id"),
        schema="nhl",
        comment="Play-by-play events. Range-partitioned by game_id, one partition per season.",
        postgresql_partition_by="RANGE (game_id)",
    )
    op.create_table(
        "player",
        sa.Column(
            "player_id", sa.Integer(), autoincrement=False, nullable=False, comment="NHL player id."
        ),
        sa.Column("first_name", sa.Text(), nullable=False, comment="First name (default locale)."),
        sa.Column("last_name", sa.Text(), nullable=False, comment="Last name (default locale)."),
        sa.Column("birth_date", sa.Date(), nullable=True, comment="Date of birth."),
        sa.Column("shoots_catches", sa.CHAR(length=1), nullable=True, comment="L or R."),
        sa.Column("position", sa.CHAR(length=1), nullable=True, comment="C, L, R, D or G."),
        sa.Column("height_cm", sa.SmallInteger(), nullable=True, comment="Height in centimetres."),
        sa.Column("weight_kg", sa.SmallInteger(), nullable=True, comment="Weight in kilograms."),
        sa.PrimaryKeyConstraint("player_id"),
        schema="nhl",
        comment="Players.",
    )
    op.create_table(
        "season",
        sa.Column(
            "season_id",
            sa.Integer(),
            autoincrement=False,
            nullable=False,
            comment="NHL season id, e.g. 20242025.",
        ),
        sa.Column(
            "start_date", sa.Date(), nullable=True, comment="First regular-season game date."
        ),
        sa.Column("end_date", sa.Date(), nullable=True, comment="Last regular-season game date."),
        sa.Column(
            "regular_season_games",
            sa.SmallInteger(),
            nullable=True,
            comment="Games per team in the regular season.",
        ),
        sa.PrimaryKeyConstraint("season_id"),
        schema="nhl",
        comment="NHL seasons.",
    )
    op.create_table(
        "shift",
        sa.Column(
            "game_id",
            sa.Integer(),
            autoincrement=False,
            nullable=False,
            comment="Game (partition key).",
        ),
        sa.Column(
            "shift_id", sa.Integer(), autoincrement=False, nullable=False, comment="NHL shift id."
        ),
        sa.Column("player_id", sa.Integer(), nullable=False, comment="Player on the ice."),
        sa.Column("team_id", sa.Integer(), nullable=False, comment="Player's team."),
        sa.Column("period", sa.SmallInteger(), nullable=False, comment="Period number."),
        sa.Column(
            "start_s", sa.Integer(), nullable=False, comment="Shift start, seconds into period."
        ),
        sa.Column("end_s", sa.Integer(), nullable=False, comment="Shift end, seconds into period."),
        sa.Column("duration_s", sa.Integer(), nullable=False, comment="Shift length in seconds."),
        sa.PrimaryKeyConstraint("game_id", "shift_id"),
        schema="nhl",
        comment="Shift charts. Range-partitioned by game_id, one partition per season.",
        postgresql_partition_by="RANGE (game_id)",
    )
    op.create_table(
        "nhl_payload",
        sa.Column(
            "id", sa.BigInteger(), autoincrement=True, nullable=False, comment="Surrogate key."
        ),
        sa.Column(
            "endpoint", sa.Text(), nullable=False, comment="Logical endpoint name, e.g. boxscore."
        ),
        sa.Column(
            "params",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            comment="Query/path parameters used.",
        ),
        sa.Column("url", sa.Text(), nullable=False, comment="Full request URL."),
        sa.Column(
            "fetched_at",
            postgresql.TIMESTAMP(timezone=True),
            nullable=False,
            comment="When the response was received (UTC).",
        ),
        sa.Column(
            "sha256",
            sa.CHAR(length=64),
            nullable=False,
            comment="SHA-256 of the response body bytes.",
        ),
        sa.Column(
            "body",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            comment="Response body as received.",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("url", "sha256", name="uq_nhl_payload_url_sha256"),
        schema="raw",
        comment="Every NHL API response, stored before parsing so data can be re-parsed offline.",
    )
    op.create_table(
        "season_coverage",
        sa.Column("season_id", sa.Integer(), nullable=False, comment="Season."),
        sa.Column("source", sa.Text(), nullable=False, comment="Data source, e.g. nhl or nst."),
        sa.Column(
            "feature", sa.Text(), nullable=False, comment="Feature key, e.g. xg, coordinates."
        ),
        sa.Column(
            "available", sa.Boolean(), nullable=False, comment="Whether the feature has data."
        ),
        sa.Column("note", sa.Text(), nullable=True, comment="Why unavailable or partial."),
        sa.ForeignKeyConstraint(
            ["season_id"],
            ["nhl.season.season_id"],
        ),
        sa.PrimaryKeyConstraint("season_id", "source", "feature"),
        schema="coverage",
        comment="Which features have data in which seasons; the app hides unavailable ones.",
    )
    op.create_table(
        "team",
        sa.Column(
            "team_id", sa.Integer(), autoincrement=False, nullable=False, comment="NHL team id."
        ),
        sa.Column("franchise_id", sa.Integer(), nullable=True, comment="Owning franchise."),
        sa.Column(
            "full_name", sa.Text(), nullable=False, comment="Team name, e.g. Toronto Maple Leafs."
        ),
        sa.ForeignKeyConstraint(
            ["franchise_id"],
            ["nhl.franchise.franchise_id"],
        ),
        sa.PrimaryKeyConstraint("team_id"),
        schema="nhl",
        comment="Teams as identified by the NHL API.",
    )
    op.create_index(
        op.f("ix_nhl_team_franchise_id"), "team", ["franchise_id"], unique=False, schema="nhl"
    )
    op.create_table(
        "player_alias",
        sa.Column("source", sa.Text(), nullable=False, comment="Data source, e.g. nst."),
        sa.Column(
            "source_name", sa.Text(), nullable=False, comment="Player name as the source spells it."
        ),
        sa.Column(
            "source_team", sa.Text(), nullable=False, comment="Team as the source spells it."
        ),
        sa.Column("season_id", sa.Integer(), nullable=False, comment="Season of the source row."),
        sa.Column(
            "player_id",
            sa.Integer(),
            nullable=True,
            comment="Resolved NHL player id; null while unresolved.",
        ),
        sa.ForeignKeyConstraint(
            ["player_id"],
            ["nhl.player.player_id"],
        ),
        sa.PrimaryKeyConstraint("source", "source_name", "source_team", "season_id"),
        schema="xref",
        comment="Maps source player names to NHL ids. Ambiguous names stay null, never guessed.",
    )
    op.create_index(
        op.f("ix_xref_player_alias_player_id"),
        "player_alias",
        ["player_id"],
        unique=False,
        schema="xref",
    )
    op.create_table(
        "game",
        sa.Column(
            "game_id",
            sa.Integer(),
            autoincrement=False,
            nullable=False,
            comment="NHL game id: season start year, 2-digit type, 4-digit number.",
        ),
        sa.Column("season_id", sa.Integer(), nullable=False, comment="Season."),
        sa.Column(
            "game_type",
            sa.SmallInteger(),
            nullable=False,
            comment="1 preseason, 2 regular season, 3 playoffs, 4 All-Star.",
        ),
        sa.Column(
            "game_date",
            sa.Date(),
            nullable=False,
            comment="Local game date as published by the NHL.",
        ),
        sa.Column(
            "start_time_utc",
            postgresql.TIMESTAMP(timezone=True),
            nullable=True,
            comment="Scheduled start (UTC).",
        ),
        sa.Column("venue", sa.Text(), nullable=True, comment="Arena name."),
        sa.Column("home_team_id", sa.Integer(), nullable=False, comment="Home team."),
        sa.Column("away_team_id", sa.Integer(), nullable=False, comment="Away team."),
        sa.Column(
            "game_state",
            sa.Text(),
            nullable=False,
            comment="NHL gameState, e.g. FUT, LIVE, OFF, PPD.",
        ),
        sa.Column(
            "home_score",
            sa.SmallInteger(),
            nullable=True,
            comment="Final home goals (null until final).",
        ),
        sa.Column(
            "away_score",
            sa.SmallInteger(),
            nullable=True,
            comment="Final away goals (null until final).",
        ),
        sa.Column(
            "last_period_type",
            sa.Text(),
            nullable=True,
            comment="REG, OT or SO for finished games.",
        ),
        sa.Column(
            "special_event",
            sa.Text(),
            nullable=True,
            comment="Non-standard event (e.g. 4 Nations, Olympics) to exclude from season stats.",
        ),
        sa.ForeignKeyConstraint(
            ["away_team_id"],
            ["nhl.team.team_id"],
        ),
        sa.ForeignKeyConstraint(
            ["home_team_id"],
            ["nhl.team.team_id"],
        ),
        sa.ForeignKeyConstraint(
            ["season_id"],
            ["nhl.season.season_id"],
        ),
        sa.PrimaryKeyConstraint("game_id"),
        schema="nhl",
        comment="Games, from schedule and boxscore endpoints.",
    )
    op.create_index(
        op.f("ix_nhl_game_away_team_id"), "game", ["away_team_id"], unique=False, schema="nhl"
    )
    op.create_index(
        op.f("ix_nhl_game_home_team_id"), "game", ["home_team_id"], unique=False, schema="nhl"
    )
    op.create_index(
        op.f("ix_nhl_game_season_id"), "game", ["season_id"], unique=False, schema="nhl"
    )
    op.create_table(
        "team_season",
        sa.Column("team_id", sa.Integer(), nullable=False, comment="Team."),
        sa.Column("season_id", sa.Integer(), nullable=False, comment="Season."),
        sa.Column(
            "abbrev",
            sa.CHAR(length=3),
            nullable=False,
            comment="Tri-code used that season, e.g. TOR.",
        ),
        sa.Column("conference", sa.Text(), nullable=True, comment="Conference name that season."),
        sa.Column("division", sa.Text(), nullable=True, comment="Division name that season."),
        sa.ForeignKeyConstraint(
            ["season_id"],
            ["nhl.season.season_id"],
        ),
        sa.ForeignKeyConstraint(
            ["team_id"],
            ["nhl.team.team_id"],
        ),
        sa.PrimaryKeyConstraint("team_id", "season_id"),
        schema="nhl",
        comment="Per-season team attributes (abbreviation and alignment change over time).",
    )
    op.create_index(
        op.f("ix_nhl_team_season_season_id"),
        "team_season",
        ["season_id"],
        unique=False,
        schema="nhl",
    )
    op.create_table(
        "team_alias",
        sa.Column("source", sa.Text(), nullable=False, comment="Data source, e.g. nst."),
        sa.Column(
            "source_name", sa.Text(), nullable=False, comment="Team name as the source spells it."
        ),
        sa.Column("team_id", sa.Integer(), nullable=False, comment="Resolved NHL team id."),
        sa.ForeignKeyConstraint(
            ["team_id"],
            ["nhl.team.team_id"],
        ),
        sa.PrimaryKeyConstraint("source", "source_name"),
        schema="xref",
        comment="Maps source team names to NHL team ids.",
    )
    op.create_index(
        op.f("ix_xref_team_alias_team_id"), "team_alias", ["team_id"], unique=False, schema="xref"
    )
    op.create_table(
        "goalie_game_stats",
        sa.Column("game_id", sa.Integer(), nullable=False, comment="Game."),
        sa.Column("player_id", sa.Integer(), nullable=False, comment="Goalie."),
        sa.Column(
            "team_id",
            sa.Integer(),
            nullable=False,
            comment="Team the goalie played for in this game.",
        ),
        sa.Column("toi_seconds", sa.Integer(), nullable=True, comment="Time on ice in seconds."),
        sa.Column("shots_against", sa.SmallInteger(), nullable=True, comment="Shots against."),
        sa.Column("saves", sa.SmallInteger(), nullable=True, comment="Saves."),
        sa.Column("goals_against", sa.SmallInteger(), nullable=True, comment="Goals against."),
        sa.Column(
            "decision", sa.CHAR(length=1), nullable=True, comment="W, L or O; null if no decision."
        ),
        sa.Column("starter", sa.Boolean(), nullable=True, comment="Whether the goalie started."),
        sa.ForeignKeyConstraint(
            ["game_id"],
            ["nhl.game.game_id"],
        ),
        sa.ForeignKeyConstraint(
            ["player_id"],
            ["nhl.player.player_id"],
        ),
        sa.ForeignKeyConstraint(
            ["team_id"],
            ["nhl.team.team_id"],
        ),
        sa.PrimaryKeyConstraint("game_id", "player_id"),
        schema="nhl",
        comment="Per-game goalie box score lines.",
    )
    op.create_index(
        op.f("ix_nhl_goalie_game_stats_player_id"),
        "goalie_game_stats",
        ["player_id"],
        unique=False,
        schema="nhl",
    )
    op.create_index(
        op.f("ix_nhl_goalie_game_stats_team_id"),
        "goalie_game_stats",
        ["team_id"],
        unique=False,
        schema="nhl",
    )
    op.create_table(
        "skater_game_stats",
        sa.Column("game_id", sa.Integer(), nullable=False, comment="Game."),
        sa.Column("player_id", sa.Integer(), nullable=False, comment="Skater."),
        sa.Column(
            "team_id",
            sa.Integer(),
            nullable=False,
            comment="Team the skater played for in this game.",
        ),
        sa.Column("toi_seconds", sa.Integer(), nullable=True, comment="Time on ice in seconds."),
        sa.Column("goals", sa.SmallInteger(), nullable=True, comment="Goals (excludes shootout)."),
        sa.Column("assists", sa.SmallInteger(), nullable=True, comment="Assists."),
        sa.Column("points", sa.SmallInteger(), nullable=True, comment="Points."),
        sa.Column("plus_minus", sa.SmallInteger(), nullable=True, comment="Plus/minus."),
        sa.Column("pim", sa.SmallInteger(), nullable=True, comment="Penalty minutes."),
        sa.Column(
            "hits", sa.SmallInteger(), nullable=True, comment="Hits (tracked since 2005-06)."
        ),
        sa.Column(
            "blocks",
            sa.SmallInteger(),
            nullable=True,
            comment="Blocked shots (tracked since 2005-06).",
        ),
        sa.Column("shots", sa.SmallInteger(), nullable=True, comment="Shots on goal."),
        sa.Column("pp_goals", sa.SmallInteger(), nullable=True, comment="Power-play goals."),
        sa.Column(
            "faceoff_win_pct",
            sa.Float(),
            nullable=True,
            comment="Faceoff win fraction 0-1, null if none taken.",
        ),
        sa.ForeignKeyConstraint(
            ["game_id"],
            ["nhl.game.game_id"],
        ),
        sa.ForeignKeyConstraint(
            ["player_id"],
            ["nhl.player.player_id"],
        ),
        sa.ForeignKeyConstraint(
            ["team_id"],
            ["nhl.team.team_id"],
        ),
        sa.PrimaryKeyConstraint("game_id", "player_id"),
        schema="nhl",
        comment="Per-game skater box score lines.",
    )
    op.create_index(
        op.f("ix_nhl_skater_game_stats_player_id"),
        "skater_game_stats",
        ["player_id"],
        unique=False,
        schema="nhl",
    )
    op.create_index(
        op.f("ix_nhl_skater_game_stats_team_id"),
        "skater_game_stats",
        ["team_id"],
        unique=False,
        schema="nhl",
    )


def downgrade() -> None:
    op.drop_index(
        op.f("ix_nhl_skater_game_stats_team_id"), table_name="skater_game_stats", schema="nhl"
    )
    op.drop_index(
        op.f("ix_nhl_skater_game_stats_player_id"), table_name="skater_game_stats", schema="nhl"
    )
    op.drop_table("skater_game_stats", schema="nhl")
    op.drop_index(
        op.f("ix_nhl_goalie_game_stats_team_id"), table_name="goalie_game_stats", schema="nhl"
    )
    op.drop_index(
        op.f("ix_nhl_goalie_game_stats_player_id"), table_name="goalie_game_stats", schema="nhl"
    )
    op.drop_table("goalie_game_stats", schema="nhl")
    op.drop_index(op.f("ix_xref_team_alias_team_id"), table_name="team_alias", schema="xref")
    op.drop_table("team_alias", schema="xref")
    op.drop_index(op.f("ix_nhl_team_season_season_id"), table_name="team_season", schema="nhl")
    op.drop_table("team_season", schema="nhl")
    op.drop_index(op.f("ix_nhl_game_season_id"), table_name="game", schema="nhl")
    op.drop_index(op.f("ix_nhl_game_home_team_id"), table_name="game", schema="nhl")
    op.drop_index(op.f("ix_nhl_game_away_team_id"), table_name="game", schema="nhl")
    op.drop_table("game", schema="nhl")
    op.drop_index(op.f("ix_xref_player_alias_player_id"), table_name="player_alias", schema="xref")
    op.drop_table("player_alias", schema="xref")
    op.drop_index(op.f("ix_nhl_team_franchise_id"), table_name="team", schema="nhl")
    op.drop_table("team", schema="nhl")
    op.drop_table("season_coverage", schema="coverage")
    op.drop_table("nhl_payload", schema="raw")
    op.drop_table("shift", schema="nhl")
    op.drop_table("season", schema="nhl")
    op.drop_table("player", schema="nhl")
    op.drop_table("play_event", schema="nhl")
    op.drop_table("franchise", schema="nhl")
    for schema in reversed(SCHEMAS):
        op.execute(f"DROP SCHEMA IF EXISTS {schema} CASCADE")
