from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import Connection, Engine, text

from retropuck.db.partitions import ensure_season_partitions
from retropuck.db.tables import include_object, metadata
from tests.conftest import alembic_config

SCHEMAS = ("raw", "nhl", "xref", "coverage", "nst")


def test_upgrade_creates_schemas(db_conn: Connection) -> None:
    rows = db_conn.execute(
        text("select schema_name from information_schema.schemata where schema_name = any(:s)"),
        {"s": list(SCHEMAS)},
    ).scalars()
    assert set(rows) == set(SCHEMAS)


def test_every_table_and_column_has_comment(db_conn: Connection) -> None:
    missing_cols = (
        db_conn.execute(
            text(
                """
            select c.table_schema || '.' || c.table_name || '.' || c.column_name
            from information_schema.columns c
            join pg_class t on t.relname = c.table_name
            join pg_namespace n on n.oid = t.relnamespace and n.nspname = c.table_schema
            where c.table_schema = any(:s)
              and not t.relispartition
              and coalesce(col_description(t.oid, c.ordinal_position), '') = ''
            """
            ),
            {"s": list(SCHEMAS)},
        )
        .scalars()
        .all()
    )
    assert missing_cols == []
    missing_tables = (
        db_conn.execute(
            text(
                """
            select n.nspname || '.' || t.relname from pg_class t
            join pg_namespace n on n.oid = t.relnamespace
            where n.nspname = any(:s) and t.relkind in ('r', 'p') and not t.relispartition
              and coalesce(obj_description(t.oid, 'pg_class'), '') = ''
            """
            ),
            {"s": list(SCHEMAS)},
        )
        .scalars()
        .all()
    )
    assert missing_tables == []


def test_downgrade_upgrade_roundtrip(db_engine: Engine, db_url: str) -> None:
    cfg = alembic_config(db_url)
    command.downgrade(cfg, "base")
    with db_engine.connect() as conn:
        left = conn.execute(
            text("select count(*) from information_schema.schemata where schema_name = any(:s)"),
            {"s": list(SCHEMAS)},
        ).scalar()
    assert left == 0
    command.upgrade(cfg, "head")


def test_ensure_season_partitions_idempotent(db_conn: Connection) -> None:
    ensure_season_partitions(db_conn, 20242025)
    ensure_season_partitions(db_conn, 20242025)
    names = (
        db_conn.execute(
            text(
                """
            select c.relname from pg_inherits i
            join pg_class c on c.oid = i.inhrelid
            join pg_class p on p.oid = i.inhparent
            where p.relname in ('play_event', 'shift') order by 1
            """
            )
        )
        .scalars()
        .all()
    )
    assert names == ["play_event_20242025", "shift_20242025"]


def test_partition_bounds_match_season(db_conn: Connection) -> None:
    ensure_season_partitions(db_conn, 20242025)
    bound = db_conn.execute(
        text(
            "select pg_get_expr(relpartbound, oid) from pg_class "
            "where relname = 'play_event_20242025'"
        )
    ).scalar_one()
    assert bound == "FOR VALUES FROM (2024000000) TO (2025000000)"


def test_table_objects_match_migrations(db_engine: Engine) -> None:
    with db_engine.connect() as conn:
        ctx = MigrationContext.configure(
            conn, opts={"include_schemas": True, "include_object": include_object}
        )
        diff = compare_metadata(ctx, metadata)
    assert diff == []
