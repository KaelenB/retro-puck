"""SQLAlchemy Core table definitions. Alembic migrations are the source of truth for DDL;
these objects mirror them for queries and loads, and must be kept in sync."""

from typing import Any

from sqlalchemy import (
    CHAR,
    BigInteger,
    Boolean,
    CheckConstraint,
    Column,
    Date,
    Float,
    ForeignKey,
    Index,
    Integer,
    MetaData,
    SmallInteger,
    Table,
    Text,
    UniqueConstraint,
)
from sqlalchemy import text as sql_text
from sqlalchemy.dialects.postgresql import JSONB, TIMESTAMP

from retropuck.sources.nst.columns import (
    GOALIE_STAT_COLUMNS,
    SKATER_OI_STAT_COLUMNS,
    SKATER_STD_STAT_COLUMNS,
    TEAM_STAT_COLUMNS,
    describe,
    describe_player,
)

metadata = MetaData()

SCHEMAS = ("raw", "nhl", "xref", "coverage", "nst")

# --- raw -------------------------------------------------------------------------------------

nhl_payload = Table(
    "nhl_payload",
    metadata,
    Column("id", BigInteger, primary_key=True, autoincrement=True, comment="Surrogate key."),
    Column("endpoint", Text, nullable=False, comment="Logical endpoint name, e.g. boxscore."),
    Column("params", JSONB, nullable=False, comment="Query/path parameters used."),
    Column("url", Text, nullable=False, comment="Full request URL."),
    Column(
        "fetched_at",
        TIMESTAMP(timezone=True),
        nullable=False,
        comment="When the response was received (UTC).",
    ),
    Column("sha256", CHAR(64), nullable=False, comment="SHA-256 of the response body bytes."),
    Column("body", JSONB, nullable=False, comment="Response body as received."),
    UniqueConstraint("url", "sha256", name="uq_nhl_payload_url_sha256"),
    schema="raw",
    comment="Every NHL API response, stored before parsing so data can be re-parsed offline.",
)

nst_payload = Table(
    "nst_payload",
    metadata,
    Column("id", BigInteger, primary_key=True, autoincrement=True, comment="Surrogate key."),
    Column("page", Text, nullable=False, comment="NST data API page, e.g. teamtable."),
    Column("params", JSONB, nullable=False, comment="Query parameters used, without the key."),
    Column("url", Text, nullable=False, comment="Request URL with the key parameter removed."),
    Column(
        "fetched_at",
        TIMESTAMP(timezone=True),
        nullable=False,
        comment="When the response was received (UTC).",
    ),
    Column("sha256", CHAR(64), nullable=False, comment="SHA-256 of the response body bytes."),
    Column("content_type", Text, comment="Response Content-Type header."),
    Column("body", Text, nullable=False, comment="Response body as received (decoded text)."),
    UniqueConstraint("url", "sha256", name="uq_nst_payload_url_sha256"),
    schema="raw",
    comment=(
        "Every Natural Stat Trick data API response, stored before parsing. Never holds the key."
    ),
)

nst_file = Table(
    "nst_file",
    metadata,
    Column("id", BigInteger, primary_key=True, autoincrement=True, comment="Surrogate key."),
    Column("sha256", CHAR(64), nullable=False, unique=True, comment="SHA-256 of the file bytes."),
    Column("filename", Text, nullable=False, comment="File name as ingested."),
    Column("kind", Text, nullable=False, comment="Detected NST table kind, e.g. teamtable."),
    Column(
        "params",
        JSONB,
        nullable=False,
        comment="Season, game type and situation given at ingest (never guessed).",
    ),
    Column("body", Text, nullable=False, comment="File contents (decoded text)."),
    Column(
        "ingested_at",
        TIMESTAMP(timezone=True),
        nullable=False,
        server_default=sql_text("now()"),
        comment="When the file was ingested (UTC).",
    ),
    schema="raw",
    comment="NST CSV exports ingested from files, stored before parsing. Re-ingest is a no-op.",
)

# --- nhl -------------------------------------------------------------------------------------

season = Table(
    "season",
    metadata,
    Column(
        "season_id",
        Integer,
        primary_key=True,
        autoincrement=False,
        comment="NHL season id, e.g. 20242025.",
    ),
    Column("start_date", Date, comment="First regular-season game date."),
    Column("end_date", Date, comment="Last regular-season game date."),
    Column("regular_season_games", SmallInteger, comment="Games per team in the regular season."),
    schema="nhl",
    comment="NHL seasons.",
)

franchise = Table(
    "franchise",
    metadata,
    Column(
        "franchise_id", Integer, primary_key=True, autoincrement=False, comment="NHL franchise id."
    ),
    Column("full_name", Text, nullable=False, comment="Current franchise name."),
    schema="nhl",
    comment="Franchises; persist across relocations and renames.",
)

team = Table(
    "team",
    metadata,
    Column("team_id", Integer, primary_key=True, autoincrement=False, comment="NHL team id."),
    Column(
        "franchise_id",
        Integer,
        ForeignKey("nhl.franchise.franchise_id"),
        index=True,
        comment="Owning franchise.",
    ),
    Column("full_name", Text, nullable=False, comment="Team name, e.g. Toronto Maple Leafs."),
    schema="nhl",
    comment="Teams as identified by the NHL API.",
)

team_season = Table(
    "team_season",
    metadata,
    Column("team_id", Integer, ForeignKey("nhl.team.team_id"), primary_key=True, comment="Team."),
    Column(
        "season_id",
        Integer,
        ForeignKey("nhl.season.season_id"),
        primary_key=True,
        index=True,
        comment="Season.",
    ),
    Column("abbrev", CHAR(3), nullable=False, comment="Tri-code used that season, e.g. TOR."),
    Column("conference", Text, comment="Conference name that season."),
    Column("division", Text, comment="Division name that season."),
    schema="nhl",
    comment="Per-season team attributes (abbreviation and alignment change over time).",
)

player = Table(
    "player",
    metadata,
    Column("player_id", Integer, primary_key=True, autoincrement=False, comment="NHL player id."),
    Column("first_name", Text, nullable=False, comment="First name (default locale)."),
    Column("last_name", Text, nullable=False, comment="Last name (default locale)."),
    Column("birth_date", Date, comment="Date of birth."),
    Column("shoots_catches", CHAR(1), comment="L or R."),
    Column("position", CHAR(1), comment="C, L, R, D or G."),
    Column("height_cm", SmallInteger, comment="Height in centimetres."),
    Column("weight_kg", SmallInteger, comment="Weight in kilograms."),
    schema="nhl",
    comment="Players.",
)

game = Table(
    "game",
    metadata,
    Column(
        "game_id",
        Integer,
        primary_key=True,
        autoincrement=False,
        comment="NHL game id: season start year, 2-digit type, 4-digit number.",
    ),
    Column(
        "season_id",
        Integer,
        ForeignKey("nhl.season.season_id"),
        nullable=False,
        index=True,
        comment="Season.",
    ),
    Column(
        "game_type",
        SmallInteger,
        nullable=False,
        comment="1 preseason, 2 regular season, 3 playoffs, 4 All-Star.",
    ),
    Column("game_date", Date, nullable=False, comment="Local game date as published by the NHL."),
    Column("start_time_utc", TIMESTAMP(timezone=True), comment="Scheduled start (UTC)."),
    Column("venue", Text, comment="Arena name."),
    Column(
        "home_team_id",
        Integer,
        ForeignKey("nhl.team.team_id"),
        nullable=False,
        index=True,
        comment="Home team.",
    ),
    Column(
        "away_team_id",
        Integer,
        ForeignKey("nhl.team.team_id"),
        nullable=False,
        index=True,
        comment="Away team.",
    ),
    Column("game_state", Text, nullable=False, comment="NHL gameState, e.g. FUT, LIVE, OFF, PPD."),
    Column("home_score", SmallInteger, comment="Final home goals (null until final)."),
    Column("away_score", SmallInteger, comment="Final away goals (null until final)."),
    Column("last_period_type", Text, comment="REG, OT or SO for finished games."),
    Column(
        "special_event",
        Text,
        comment="Special event name, e.g. Global Series; game_type decides stats.",
    ),
    schema="nhl",
    comment="Games, from schedule and boxscore endpoints.",
)

skater_game_stats = Table(
    "skater_game_stats",
    metadata,
    Column("game_id", Integer, ForeignKey("nhl.game.game_id"), primary_key=True, comment="Game."),
    Column(
        "player_id",
        Integer,
        ForeignKey("nhl.player.player_id"),
        primary_key=True,
        index=True,
        comment="Skater.",
    ),
    Column(
        "team_id",
        Integer,
        ForeignKey("nhl.team.team_id"),
        nullable=False,
        index=True,
        comment="Team the skater played for in this game.",
    ),
    Column("toi_seconds", Integer, comment="Time on ice in seconds."),
    Column("goals", SmallInteger, comment="Goals (excludes shootout)."),
    Column("assists", SmallInteger, comment="Assists."),
    Column("points", SmallInteger, comment="Points."),
    Column("plus_minus", SmallInteger, comment="Plus/minus."),
    Column("pim", SmallInteger, comment="Penalty minutes."),
    Column("hits", SmallInteger, comment="Hits (tracked since 2005-06)."),
    Column("blocks", SmallInteger, comment="Blocked shots (tracked since 2005-06)."),
    Column("shots", SmallInteger, comment="Shots on goal."),
    Column("pp_goals", SmallInteger, comment="Power-play goals."),
    Column("faceoff_win_pct", Float, comment="Faceoff win fraction 0-1, null if none taken."),
    schema="nhl",
    comment="Per-game skater box score lines.",
)

goalie_game_stats = Table(
    "goalie_game_stats",
    metadata,
    Column("game_id", Integer, ForeignKey("nhl.game.game_id"), primary_key=True, comment="Game."),
    Column(
        "player_id",
        Integer,
        ForeignKey("nhl.player.player_id"),
        primary_key=True,
        index=True,
        comment="Goalie.",
    ),
    Column(
        "team_id",
        Integer,
        ForeignKey("nhl.team.team_id"),
        nullable=False,
        index=True,
        comment="Team the goalie played for in this game.",
    ),
    Column("toi_seconds", Integer, comment="Time on ice in seconds."),
    Column("shots_against", SmallInteger, comment="Shots against."),
    Column("saves", SmallInteger, comment="Saves."),
    Column("goals_against", SmallInteger, comment="Goals against."),
    Column("decision", CHAR(1), comment="W, L or O; null if no decision."),
    Column("starter", Boolean, comment="Whether the goalie started."),
    schema="nhl",
    comment="Per-game goalie box score lines.",
)

play_event = Table(
    "play_event",
    metadata,
    Column(
        "game_id", Integer, primary_key=True, autoincrement=False, comment="Game (partition key)."
    ),
    Column(
        "event_id",
        Integer,
        primary_key=True,
        autoincrement=False,
        comment="NHL eventId, unique within a game.",
    ),
    Column("sort_order", Integer, nullable=False, comment="NHL sortOrder within the game."),
    Column("period", SmallInteger, nullable=False, comment="Period number (5 = shootout in REG)."),
    Column("period_type", Text, nullable=False, comment="REG, OT or SO."),
    Column("time_in_period_s", Integer, nullable=False, comment="Elapsed seconds in period."),
    Column(
        "situation_code",
        CHAR(4),
        comment="NHL situationCode: away goalie, away skaters, home skaters, home goalie.",
    ),
    Column("type_desc", Text, nullable=False, comment="Event type, e.g. shot-on-goal, goal."),
    Column("x", SmallInteger, comment="X coordinate in feet; null when not recorded."),
    Column("y", SmallInteger, comment="Y coordinate in feet; null when not recorded."),
    Column("zone", CHAR(1), comment="O, D or N relative to the event owner."),
    Column("event_owner_team_id", Integer, comment="Team credited with the event."),
    Column("player_1_id", Integer, comment="Primary player (shooter, scorer, hitter, winner)."),
    Column("player_2_id", Integer, comment="Secondary player (assist 1, hittee, loser)."),
    Column("player_3_id", Integer, comment="Tertiary player (assist 2)."),
    Column("goalie_id", Integer, comment="Goalie in net for shot events."),
    Column("shot_type", Text, comment="Shot type, e.g. wrist, snap, slap."),
    Column("details", JSONB, comment="Remaining event details as received."),
    schema="nhl",
    postgresql_partition_by="RANGE (game_id)",
    comment="Play-by-play events. Range-partitioned by game_id, one partition per season.",
)

shift = Table(
    "shift",
    metadata,
    Column(
        "game_id", Integer, primary_key=True, autoincrement=False, comment="Game (partition key)."
    ),
    Column("shift_id", Integer, primary_key=True, autoincrement=False, comment="NHL shift id."),
    Column("player_id", Integer, nullable=False, comment="Player on the ice."),
    Column("team_id", Integer, nullable=False, comment="Player's team."),
    Column("period", SmallInteger, nullable=False, comment="Period number."),
    Column("start_s", Integer, nullable=False, comment="Shift start, seconds into period."),
    Column("end_s", Integer, nullable=False, comment="Shift end, seconds into period."),
    Column("duration_s", Integer, nullable=False, comment="Shift length in seconds."),
    schema="nhl",
    postgresql_partition_by="RANGE (game_id)",
    comment="Shift charts. Range-partitioned by game_id, one partition per season.",
)

# --- xref ------------------------------------------------------------------------------------

player_alias = Table(
    "player_alias",
    metadata,
    Column("source", Text, primary_key=True, comment="Data source, e.g. nst."),
    Column("source_name", Text, primary_key=True, comment="Player name as the source spells it."),
    Column("source_team", Text, primary_key=True, comment="Team as the source spells it."),
    Column("season_id", Integer, primary_key=True, comment="Season of the source row."),
    Column(
        "player_id",
        Integer,
        ForeignKey("nhl.player.player_id"),
        index=True,
        comment="Resolved NHL player id; null while unresolved.",
    ),
    schema="xref",
    comment="Maps source player names to NHL ids. Ambiguous names stay null, never guessed.",
)

team_alias = Table(
    "team_alias",
    metadata,
    Column("source", Text, primary_key=True, comment="Data source, e.g. nst."),
    Column("source_name", Text, primary_key=True, comment="Team name as the source spells it."),
    Column(
        "team_id",
        Integer,
        ForeignKey("nhl.team.team_id"),
        nullable=False,
        index=True,
        comment="Resolved NHL team id.",
    ),
    schema="xref",
    comment="Maps source team names to NHL team ids.",
)

team_alias_unmatched = Table(
    "team_alias_unmatched",
    metadata,
    Column("source", Text, primary_key=True, comment="Data source, e.g. nst."),
    Column("source_name", Text, primary_key=True, comment="Team name the source used."),
    Column("season_id", Integer, primary_key=True, comment="Season it appeared in."),
    Column(
        "first_seen",
        TIMESTAMP(timezone=True),
        nullable=False,
        comment="When the importer first failed to resolve it.",
    ),
    schema="xref",
    comment="Source team names with no team_alias match. Add aliases, never guess.",
)

# --- nst -------------------------------------------------------------------------------------

nst_team_season = Table(
    "team_season",
    metadata,
    Column("season_id", Integer, primary_key=True, autoincrement=False, comment="Season."),
    Column("game_type", SmallInteger, primary_key=True, comment="2 regular season, 3 playoffs."),
    Column("situation", Text, primary_key=True, comment="NST sit, e.g. 5v5, all, pp, 5v4."),
    Column(
        "team_id",
        Integer,
        ForeignKey("nhl.team.team_id"),
        primary_key=True,
        index=True,
        comment="NHL team id, resolved from the NST team name.",
    ),
    Column("team_name", Text, nullable=False, comment="Team name as NST shows it."),
    *[Column(c, Float, comment=describe(c)) for c in TEAM_STAT_COLUMNS],
    schema="nst",
    comment="NST team season totals (counts, score=all, both venues) per situation.",
)


def _nst_player_keys(*, position: bool) -> list[Column[Any]]:
    cols: list[Column[Any]] = [
        Column("season_id", Integer, primary_key=True, autoincrement=False, comment="Season."),
        Column(
            "game_type", SmallInteger, primary_key=True, comment="2 regular season, 3 playoffs."
        ),
        Column("situation", Text, primary_key=True, comment="NST sit, e.g. 5v5, all, pp, 5v4."),
        Column(
            "player_id",
            Integer,
            primary_key=True,
            autoincrement=False,
            index=True,
            comment="NHL player id, from NST's playerid link. No FK: may precede the NHL import.",
        ),
        Column("player_name", Text, nullable=False, comment="Player name as NST shows it."),
        Column(
            "teams",
            Text,
            nullable=False,
            comment="NST team code(s); traded players list every team, e.g. 'CHI, EDM'.",
        ),
    ]
    if position:
        cols.append(Column("position", Text, comment="Position(s) as NST shows them, e.g. C, D."))
    return cols


nst_skater_individual = Table(
    "skater_season_individual",
    metadata,
    *_nst_player_keys(position=True),
    *[Column(c, Float, comment=describe_player(c)) for c in SKATER_STD_STAT_COLUMNS],
    schema="nst",
    comment="NST skater individual season totals per situation; traded players get one row.",
)

nst_skater_onice = Table(
    "skater_season_onice",
    metadata,
    *_nst_player_keys(position=True),
    *[Column(c, Float, comment=describe_player(c, on_ice=True)) for c in SKATER_OI_STAT_COLUMNS],
    schema="nst",
    comment="NST skater on-ice season totals per situation; traded players get one row.",
)

nst_goalie_season = Table(
    "goalie_season",
    metadata,
    *_nst_player_keys(position=False),
    *[Column(c, Float, comment=describe_player(c)) for c in GOALIE_STAT_COLUMNS],
    schema="nst",
    comment="NST goalie season totals (counts) per situation. Traded goalies: one row.",
)

# --- coverage --------------------------------------------------------------------------------

season_coverage = Table(
    "season_coverage",
    metadata,
    Column(
        "season_id",
        Integer,
        ForeignKey("nhl.season.season_id"),
        primary_key=True,
        comment="Season.",
    ),
    Column("source", Text, primary_key=True, comment="Data source, e.g. nhl or nst."),
    Column("feature", Text, primary_key=True, comment="Feature key, e.g. xg, coordinates."),
    Column("available", Boolean, nullable=False, comment="Whether the feature has data."),
    Column("note", Text, comment="Why unavailable or partial."),
    schema="coverage",
    comment="Which features have data in which seasons; the app hides unavailable ones.",
)

# --- acq -------------------------------------------------------------------------------------

WORK_STATUSES = ("missing", "done", "failed", "unavailable")

work_item = Table(
    "work_item",
    metadata,
    Column("id", BigInteger, primary_key=True, autoincrement=True, comment="Surrogate key."),
    Column("source", Text, nullable=False, comment="Data source: nhl or nst."),
    Column("dataset", Text, nullable=False, comment="Unit type, e.g. nhl.game, nst.teamtable."),
    Column("season_id", Integer, nullable=False, comment="Season the unit belongs to."),
    Column("key", Text, nullable=False, comment="Unit key within the dataset, e.g. a game id."),
    Column(
        "priority",
        SmallInteger,
        nullable=False,
        server_default=sql_text("10"),
        comment="0 is hot (recent data); higher numbers are backfill.",
    ),
    Column(
        "status",
        Text,
        nullable=False,
        server_default=sql_text("'missing'"),
        comment="missing, done, failed or unavailable.",
    ),
    Column(
        "cost",
        Integer,
        nullable=False,
        comment="Estimated cost: NST tokens for nst, NHL API calls for nhl.",
    ),
    Column(
        "attempts",
        Integer,
        nullable=False,
        server_default=sql_text("0"),
        comment="Failed fetch attempts so far.",
    ),
    Column(
        "next_attempt_at",
        TIMESTAMP(timezone=True),
        comment="Earliest time to retry after a failure (backoff).",
    ),
    Column("last_error", Text, comment="Last error, with any API key redacted."),
    Column("fulfilled_by", Text, comment="How it was filled: api or file."),
    Column("note", Text, comment="Why unavailable, or runner notes such as a pending NST key."),
    Column(
        "updated_at",
        TIMESTAMP(timezone=True),
        nullable=False,
        server_default=sql_text("now()"),
        comment="Last status change (UTC).",
    ),
    UniqueConstraint("source", "dataset", "key", name="uq_work_item_source_dataset_key"),
    CheckConstraint(
        "status IN ('missing', 'done', 'failed', 'unavailable')", name="ck_work_item_status"
    ),
    CheckConstraint("fulfilled_by IN ('api', 'file')", name="ck_work_item_fulfilled_by"),
    Index("ix_work_item_queue", "status", "priority", sql_text("season_id DESC")),
    schema="acq",
    comment="Acquisition ledger: one row per expected unit of source data and its status.",
)

NHL_MAX_CALLS_PER_HOUR = 3600  # the 1 s minimum spacing between nhle.com calls

control = Table(
    "control",
    metadata,
    Column(
        "id",
        SmallInteger,
        primary_key=True,
        server_default=sql_text("1"),
        comment="Always 1: a single settings row.",
    ),
    Column(
        "paused",
        Boolean,
        nullable=False,
        server_default=sql_text("false"),
        comment="True stops all fetching within one unit of work; acquire keeps polling.",
    ),
    Column(
        "nhl_calls_per_hour",
        Integer,
        nullable=False,
        server_default=sql_text("600"),
        comment="NHL API budget per hour, 0 to 3600 (1 s spacing is the ceiling).",
    ),
    Column(
        "nst_budget_pct",
        SmallInteger,
        nullable=False,
        server_default=sql_text("100"),
        comment="Share of NST's token refill the runner may spend, 0 to 100.",
    ),
    Column(
        "updated_at",
        TIMESTAMP(timezone=True),
        nullable=False,
        server_default=sql_text("now()"),
        comment="Last change (UTC).",
    ),
    CheckConstraint("id = 1", name="ck_control_single_row"),
    CheckConstraint(
        f"nhl_calls_per_hour BETWEEN 0 AND {NHL_MAX_CALLS_PER_HOUR}", name="ck_control_nhl_rate"
    ),
    CheckConstraint("nst_budget_pct BETWEEN 0 AND 100", name="ck_control_nst_pct"),
    schema="acq",
    comment="Run-time acquisition controls, edited from the Coverage page; read every unit.",
)


# Objects created with raw SQL in migrations because the metadata can't express them, such as
# expression indexes. Alembic's autogenerate and the schema test skip them.
UNMANAGED = frozenset({("index", "ix_player_name_trgm")})


def include_object(
    obj: object, name: str | None, type_: str, reflected: bool, compare_to: object
) -> bool:
    return (type_, name) not in UNMANAGED
