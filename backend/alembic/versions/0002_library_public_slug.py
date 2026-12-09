"""Add public_slug column to libraries.

Revision ID: 0002_library_public_slug
Revises: 0001_initial
Create Date: 2026-12-09 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "0002_library_public_slug"
down_revision: Union[str, Sequence[str], None] = "0001_initial"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add nullable unique public_slug column and index to libraries."""
    op.add_column(
        "libraries",
        sa.Column("public_slug", sa.String(length=80), nullable=True),
    )
    op.create_index(
        "ix_libraries_public_slug",
        "libraries",
        ["public_slug"],
        unique=True,
    )


def downgrade() -> None:
    """Drop public_slug index and column from libraries."""
    op.drop_index("ix_libraries_public_slug", table_name="libraries")
    op.drop_column("libraries", "public_slug")
