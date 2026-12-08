"""acquisition: acq schema, acq.work_item ledger, acq.coverage view, raw.nst_file.

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-08
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0004"
down_revision: str | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

COVERAGE_VIEW = """
CREATE VIEW acq.coverage AS
SELECT source,
       dataset,
       season_id,
       count(*)::int AS expected,
       count(*) FILTER (WHERE status = 'done')::int AS done,
       count(*) FILTER (WHERE status = 'failed')::int AS failed,
       count(*) FILTER (WHERE status = 'unavailable')::int AS unavailable,
       count(*) FILTER (WHERE status = 'missing')::int AS missing,
       coalesce(
         round(
           100.0 * count(*) FILTER (WHERE status = 'done')
           / nullif(count(*) FILTER (WHERE status <> 'unavailable'), 0),
           2
         ),
         0
       )::numeric(5, 2) AS pct
  FROM acq.work_item
 GROUP BY source, dataset, season_id
"""


def upgrade() -> None:
    op.execute("CREATE SCHEMA IF NOT EXISTS acq")
    op.create_table(
        "nst_file",
        sa.Column(
            "id", sa.BigInteger(), autoincrement=True, nullable=False, comment="Surrogate key."
        ),
        sa.Column("sha256", sa.CHAR(64), nullable=False, comment="SHA-256 of the file bytes."),
        sa.Column("filename", sa.Text(), nullable=False, comment="File name as ingested."),
        sa.Column(
            "kind", sa.Text(), nullable=False, comment="Detected NST table kind, e.g. teamtable."
        ),
        sa.Column(
            "params",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            comment="Season, game type and situation given at ingest (never guessed).",
        ),
        sa.Column("body", sa.Text(), nullable=False, comment="File contents (decoded text)."),
        sa.Column(
            "ingested_at",
            postgresql.TIMESTAMP(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
            comment="When the file was ingested (UTC).",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("sha256"),
        schema="raw",
        comment="NST CSV exports ingested from files, stored before parsing. Re-ingest is a no-op.",
    )
    op.create_table(
        "work_item",
        sa.Column(
            "id", sa.BigInteger(), autoincrement=True, nullable=False, comment="Surrogate key."
        ),
        sa.Column("source", sa.Text(), nullable=False, comment="Data source: nhl or nst."),
        sa.Column(
            "dataset", sa.Text(), nullable=False, comment="Unit type, e.g. nhl.game, nst.teamtable."
        ),
        sa.Column("season_id", sa.Integer(), nullable=False, comment="Season the unit belongs to."),
        sa.Column(
            "key", sa.Text(), nullable=False, comment="Unit key within the dataset, e.g. a game id."
        ),
        sa.Column(
            "priority",
            sa.SmallInteger(),
            server_default=sa.text("10"),
            nullable=False,
            comment="0 is hot (recent data); higher numbers are backfill.",
        ),
        sa.Column(
            "status",
            sa.Text(),
            server_default=sa.text("'missing'"),
            nullable=False,
            comment="missing, done, failed or unavailable.",
        ),
        sa.Column(
            "cost",
            sa.Integer(),
            nullable=False,
            comment="Estimated cost: NST tokens for nst, NHL API calls for nhl.",
        ),
        sa.Column(
            "attempts",
            sa.Integer(),
            server_default=sa.text("0"),
            nullable=False,
            comment="Failed fetch attempts so far.",
        ),
        sa.Column(
            "next_attempt_at",
            postgresql.TIMESTAMP(timezone=True),
            nullable=True,
            comment="Earliest time to retry after a failure (backoff).",
        ),
        sa.Column(
            "last_error", sa.Text(), nullable=True, comment="Last error, with any API key redacted."
        ),
        sa.Column(
            "fulfilled_by", sa.Text(), nullable=True, comment="How it was filled: api or file."
        ),
        sa.Column(
            "note",
            sa.Text(),
            nullable=True,
            comment="Why unavailable, or runner notes such as a pending NST key.",
        ),
        sa.Column(
            "updated_at",
            postgresql.TIMESTAMP(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
            comment="Last status change (UTC).",
        ),
        sa.CheckConstraint(
            "status IN ('missing', 'done', 'failed', 'unavailable')", name="ck_work_item_status"
        ),
        sa.CheckConstraint("fulfilled_by IN ('api', 'file')", name="ck_work_item_fulfilled_by"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("source", "dataset", "key", name="uq_work_item_source_dataset_key"),
        schema="acq",
        comment="Acquisition ledger: one row per expected unit of source data and its status.",
    )
    op.create_index(
        "ix_work_item_queue",
        "work_item",
        ["status", "priority", sa.text("season_id DESC")],
        schema="acq",
    )
    op.execute(COVERAGE_VIEW)
    op.execute(
        "COMMENT ON VIEW acq.coverage IS "
        "'Ledger counts and % complete per source, dataset and season. "
        "pct = done / (expected - unavailable), 0 when nothing is available.'"
    )


def downgrade() -> None:
    op.execute("DROP VIEW acq.coverage")
    op.drop_index("ix_work_item_queue", table_name="work_item", schema="acq")
    op.drop_table("work_item", schema="acq")
    op.drop_table("nst_file", schema="raw")
    op.execute("DROP SCHEMA acq")
