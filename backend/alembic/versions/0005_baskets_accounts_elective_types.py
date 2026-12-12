"""0005 credit baskets, portal staff accounts, and general / technical elective types

Revision ID: 0005_baskets_accounts_elective_types
Revises: 0004_extraction_job_document
Create Date: 2026-12-12 12:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0005_baskets_accounts_elective_types"
down_revision: str | None = "0004_extraction_job_document"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# IS-coded electives are the faculty's management, humanities and arts courses; every other elective is technical.
# The bundled catalogs use the same rule, so a database seeded before this revision matches them afterwards.
_GENERAL_ELECTIVE_PREFIX = "IS%"


def upgrade() -> None:
    op.create_table(
        "credit_baskets",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "program_id",
            sa.String(),
            sa.ForeignKey("degree_programs.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("required_credits", sa.Integer(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("program_id", "name", name="uq_credit_baskets_program_name"),
    )
    op.create_index("ix_credit_baskets_program_id", "credit_baskets", ["program_id"])

    op.create_table(
        "basket_courses",
        sa.Column(
            "basket_id",
            sa.Integer(),
            sa.ForeignKey("credit_baskets.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "course_id",
            sa.String(),
            sa.ForeignKey("courses.id", ondelete="CASCADE"),
            primary_key=True,
        ),
    )

    op.create_table(
        "staff_accounts",
        sa.Column("username", sa.String(64), primary_key=True),
        sa.Column("password_hash", sa.String(), nullable=False),
        sa.Column("role", sa.String(), nullable=False),
        sa.Column("created_by", sa.String(64), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    courses = sa.table("courses", sa.column("code", sa.String()), sa.column("type", sa.String()))
    op.execute(
        courses.update()
        .where(courses.c.type == "ELECTIVE", courses.c.code.like(_GENERAL_ELECTIVE_PREFIX))
        .values(type="GENERAL_ELECTIVE")
    )
    op.execute(courses.update().where(courses.c.type == "ELECTIVE").values(type="TECHNICAL_ELECTIVE"))


def downgrade() -> None:
    courses = sa.table("courses", sa.column("type", sa.String()))
    op.execute(
        courses.update()
        .where(courses.c.type.in_(("GENERAL_ELECTIVE", "TECHNICAL_ELECTIVE")))
        .values(type="ELECTIVE")
    )
    op.drop_table("staff_accounts")
    op.drop_table("basket_courses")
    op.drop_index("ix_credit_baskets_program_id", table_name="credit_baskets")
    op.drop_table("credit_baskets")
