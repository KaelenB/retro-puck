"""Retry games that failed on shift charts with a null hexValue.

Data only; no schema change.

Revision ID: 0012
Revises: 0011
Create Date: 2026-12-15
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0012"
down_revision: str | None = "0011"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        """
        UPDATE acq.work_item
           SET status = 'missing', attempts = 0, next_attempt_at = NULL, last_error = NULL,
               updated_at = now()
         WHERE status IN ('failed', 'missing')
           AND last_error LIKE '%validation error%for ShiftCharts%'
        """
    )


def downgrade() -> None:
    pass  # retried rows keep whatever status the runner gave them
