"""Add user profile fields, user_stats, and user_achievements tables.

Revision ID: 0003_profile_and_gamification
Revises: 0002_library_public_slug
Create Date: 2026-12-09 21:05:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "0003_profile_and_gamification"
down_revision: Union[str, Sequence[str], None] = "0002_library_public_slug"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add bio/avatar_url to users and create user_stats and user_achievements."""
    op.add_column("users", sa.Column("bio", sa.String(length=400), nullable=True))
    op.add_column(
        "users", sa.Column("avatar_url", sa.String(length=255), nullable=True)
    )

    op.create_table(
        "user_stats",
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("xp", sa.Integer(), server_default="0", nullable=False),
        sa.Column("level", sa.Integer(), server_default="1", nullable=False),
        sa.Column(
            "current_streak_days", sa.Integer(), server_default="0", nullable=False
        ),
        sa.Column(
            "longest_streak_days", sa.Integer(), server_default="0", nullable=False
        ),
        sa.Column("last_activity_date", sa.Date(), nullable=True),
        sa.Column(
            "total_books_created", sa.Integer(), server_default="0", nullable=False
        ),
        sa.Column(
            "total_pomodoros_completed",
            sa.Integer(),
            server_default="0",
            nullable=False,
        ),
        sa.Column(
            "total_reviews_completed", sa.Integer(), server_default="0", nullable=False
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
    )

    op.create_table(
        "user_achievements",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("achievement_key", sa.String(length=64), nullable=False),
        sa.Column(
            "unlocked_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.UniqueConstraint(
            "user_id",
            "achievement_key",
            name="uq_user_achievements_user_id_achievement_key",
        ),
    )
    op.create_index(
        "ix_user_achievements_user_id",
        "user_achievements",
        ["user_id"],
    )


def downgrade() -> None:
    """Drop user_achievements, user_stats, and user profile columns."""
    op.drop_index("ix_user_achievements_user_id", table_name="user_achievements")
    op.drop_table("user_achievements")
    op.drop_table("user_stats")
    op.drop_column("users", "avatar_url")
    op.drop_column("users", "bio")
