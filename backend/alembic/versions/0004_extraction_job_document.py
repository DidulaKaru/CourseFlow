"""0004 keep the uploaded document and who uploaded and committed each extraction job

Revision ID: 0004_extraction_job_document
Revises: 0003_extraction_jobs_table
Create Date: 2026-12-05 10:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0004_extraction_job_document"
down_revision: str | None = "0003_extraction_jobs_table"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # All nullable: jobs created before this revision have no stored document or recorded staff member.
    with op.batch_alter_table("extraction_jobs") as batch_op:
        batch_op.add_column(sa.Column("document", sa.LargeBinary(), nullable=True))
        batch_op.add_column(sa.Column("uploaded_by", sa.String(), nullable=True))
        batch_op.add_column(sa.Column("committed_by", sa.String(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("extraction_jobs") as batch_op:
        batch_op.drop_column("committed_by")
        batch_op.drop_column("uploaded_by")
        batch_op.drop_column("document")
