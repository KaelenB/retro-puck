"""Retry season discovery rows that failed on schedule games without a gameDate.

Old exhibition games (1990-91) have no gameDate; 0008 requeued those seasons before the fix
shipped, so they may have failed again. Data only; no schema change.

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-14
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0009"
down_revision: str | None = "0008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        """
        UPDATE acq.work_item
           SET status = 'missing', attempts = 0, next_attempt_at = NULL, last_error = NULL,
               updated_at = now()
         WHERE status IN ('failed', 'missing')
           AND last_error LIKE '%validation error%for ClubSchedule%'
        """
    )


def downgrade() -> None:
    pass  # retried rows keep whatever status the runner gave them
