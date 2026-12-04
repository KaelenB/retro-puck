"""raw.nst_payload: Natural Stat Trick data API responses (key never stored).

Revision ID: 0002
Revises: 0001
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "nst_payload",
        sa.Column(
            "id", sa.BigInteger(), autoincrement=True, nullable=False, comment="Surrogate key."
        ),
        sa.Column("page", sa.Text(), nullable=False, comment="NST data API page, e.g. teamtable."),
        sa.Column(
            "params",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            comment="Query parameters used, without the key.",
        ),
        sa.Column(
            "url", sa.Text(), nullable=False, comment="Request URL with the key parameter removed."
        ),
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
            "content_type", sa.Text(), nullable=True, comment="Response Content-Type header."
        ),
        sa.Column(
            "body", sa.Text(), nullable=False, comment="Response body as received (decoded text)."
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("url", "sha256", name="uq_nst_payload_url_sha256"),
        schema="raw",
        comment="Every Natural Stat Trick data API response, stored before parsing. "
        "Never holds the key.",
    )


def downgrade() -> None:
    op.drop_table("nst_payload", schema="raw")
