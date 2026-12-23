"""Retry games that failed because the boxscore left out stats: unused backup goalies, and
skaters without ice time.

Data only; no schema change.

Revision ID: 0015
Revises: 0014
Create Date: 2026-12-23
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0015"
down_revision: str | None = "0014"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        """
        UPDATE acq.work_item
           SET status = 'missing', attempts = 0, next_attempt_at = NULL, last_error = NULL,
               updated_at = now()
         WHERE status IN ('failed', 'missing')
           AND last_error LIKE '%validation error%for Boxscore%'
        """
    )


def downgrade() -> None:
    pass  # retried rows keep whatever status the runner gave them
