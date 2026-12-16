"""Retry games that failed on shift chart rows with an empty endTime.

Data only; no schema change.

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-16
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0013"
down_revision: str | None = "0012"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        """
        UPDATE acq.work_item
           SET status = 'missing', attempts = 0, next_attempt_at = NULL, last_error = NULL,
               updated_at = now()
         WHERE status IN ('failed', 'missing')
           AND last_error LIKE '%not enough values to unpack (expected 2, got 1)%'
        """
    )


def downgrade() -> None:
    pass  # retried rows keep whatever status the runner gave them
