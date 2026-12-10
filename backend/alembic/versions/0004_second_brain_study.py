"""Add Second Brain study tables (pomodoro_sessions, study_cards, study_review_logs, user_study_preferences).

Revision ID: 0004_second_brain_study
Revises: 0003_profile_and_gamification
Create Date: 2026-12-09 21:45:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "0004_second_brain_study"
down_revision: Union[str, Sequence[str], None] = "0003_profile_and_gamification"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create pomodoro_sessions, study_cards, study_review_logs, and user_study_preferences."""
    op.create_table(
        "pomodoro_sessions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "book_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("books.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("duration_minutes", sa.Integer(), nullable=False),
        sa.Column(
            "completed_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("notes", sa.String(length=300), nullable=True),
    )
    op.create_index("ix_pomodoro_sessions_user_id", "pomodoro_sessions", ["user_id"])
    op.create_index("ix_pomodoro_sessions_book_id", "pomodoro_sessions", ["book_id"])

    op.create_table(
        "study_cards",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "book_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("books.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("heading_context", sa.String(length=500), nullable=True),
        sa.Column("prompt", sa.Text(), nullable=False),
        sa.Column("answer", sa.Text(), nullable=False),
        sa.Column(
            "card_type",
            sa.String(length=32),
            server_default="flashcard",
            nullable=False,
        ),
        sa.Column("ease_factor", sa.Float(), server_default="2.5", nullable=False),
        sa.Column("interval_days", sa.Integer(), server_default="0", nullable=False),
        sa.Column("repetitions", sa.Integer(), server_default="0", nullable=False),
        sa.Column(
            "next_review_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("last_reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
    )
    op.create_index("ix_study_cards_user_id", "study_cards", ["user_id"])
    op.create_index("ix_study_cards_book_id", "study_cards", ["book_id"])
    op.create_index("ix_study_cards_next_review_at", "study_cards", ["next_review_at"])

    op.create_table(
        "study_review_logs",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "card_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("study_cards.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("quality", sa.Integer(), nullable=False),
        sa.Column(
            "reviewed_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
    )
    op.create_index("ix_study_review_logs_card_id", "study_review_logs", ["card_id"])
    op.create_index("ix_study_review_logs_user_id", "study_review_logs", ["user_id"])

    op.create_table(
        "user_study_preferences",
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "pomodoro_focus_min", sa.Integer(), server_default="25", nullable=False
        ),
        sa.Column(
            "pomodoro_short_break_min", sa.Integer(), server_default="5", nullable=False
        ),
        sa.Column(
            "pomodoro_long_break_min", sa.Integer(), server_default="15", nullable=False
        ),
        sa.Column(
            "email_reminders_enabled",
            sa.Boolean(),
            server_default="false",
            nullable=False,
        ),
        sa.Column(
            "reminder_hour_utc", sa.Integer(), server_default="12", nullable=False
        ),
        sa.Column("last_reminder_sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "ai_messages_today", sa.Integer(), server_default="0", nullable=False
        ),
        sa.Column("ai_messages_date", sa.Date(), nullable=True),
    )


def downgrade() -> None:
    """Drop Second Brain study tables."""
    op.drop_table("user_study_preferences")
    op.drop_index("ix_study_review_logs_user_id", table_name="study_review_logs")
    op.drop_index("ix_study_review_logs_card_id", table_name="study_review_logs")
    op.drop_table("study_review_logs")
    op.drop_index("ix_study_cards_next_review_at", table_name="study_cards")
    op.drop_index("ix_study_cards_book_id", table_name="study_cards")
    op.drop_index("ix_study_cards_user_id", table_name="study_cards")
    op.drop_table("study_cards")
    op.drop_index("ix_pomodoro_sessions_book_id", table_name="pomodoro_sessions")
    op.drop_index("ix_pomodoro_sessions_user_id", table_name="pomodoro_sessions")
    op.drop_table("pomodoro_sessions")
