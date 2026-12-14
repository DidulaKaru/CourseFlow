"""0006 retire the CAPSTONE course type: a capstone is a core module

Revision ID: 0006_retire_capstone_type
Revises: 0005_baskets_and_accounts
Create Date: 2026-12-14 12:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0006_retire_capstone_type"
down_revision: str | None = "0005_baskets_and_accounts"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    courses = sa.table("courses", sa.column("type", sa.String()))
    op.execute(courses.update().where(courses.c.type == "CAPSTONE").values(type="CORE"))


def downgrade() -> None:
    # Which core courses used to be capstones is not recorded, so there is nothing to restore.
    pass
