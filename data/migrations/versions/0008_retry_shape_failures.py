"""Retry ledger rows that failed on NHL/NST response changes fixed in this release.

ClubSchedule edge fields and logos, null shift detailCode, and NST playoff team tables
without standings columns made these rows fail or back off. Data only; no schema change.

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-14
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0008"
down_revision: str | None = "0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        """
        UPDATE acq.work_item
           SET status = 'missing', attempts = 0, next_attempt_at = NULL, last_error = NULL,
               updated_at = now()
         WHERE status IN ('failed', 'missing')
           AND (last_error LIKE '%validation error%for ClubSchedule%'
                OR last_error LIKE '%validation error%for ShiftCharts%'
                OR (last_error LIKE 'NstShapeError: teamtable: columns changed; added=[]%'
                    AND last_error LIKE '%''otl'', ''point_pct'', ''points'', ''row''%'))
        """
    )


def downgrade() -> None:
    pass  # retried rows keep whatever status the runner gave them
