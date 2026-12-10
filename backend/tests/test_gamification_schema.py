import uuid
from datetime import date

import pytest
from sqlalchemy import UniqueConstraint, inspect
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.models import User, UserAchievement, UserStats


def test_user_and_gamification_tables_schema_metadata() -> None:
    """Verify User profile columns, UserStats columns, and UserAchievement unique constraint."""
    user_cols = {col.name: col for col in inspect(User).columns}
    assert "bio" in user_cols
    assert user_cols["bio"].nullable is True
    assert "avatar_url" in user_cols
    assert user_cols["avatar_url"].nullable is True

    stats_cols = {col.name for col in inspect(UserStats).columns}
    assert {
        "user_id",
        "xp",
        "level",
        "current_streak_days",
        "longest_streak_days",
        "last_activity_date",
        "total_books_created",
        "total_pomodoros_completed",
        "total_reviews_completed",
        "updated_at",
    }.issubset(stats_cols)

    ach_table = UserAchievement.__table__
    unique_cols = [
        tuple(c.columns.keys())
        for c in ach_table.constraints
        if isinstance(c, UniqueConstraint)
    ]
    assert ("user_id", "achievement_key") in unique_cols

    settings = get_settings()
    assert settings.uploads_dir


@pytest.mark.asyncio
async def test_user_achievement_unique_constraint_enforced(
    db_session: AsyncSession,
) -> None:
    """Database must reject duplicate (user_id, achievement_key) rows."""
    user = User(
        email=f"schema-{uuid.uuid4().hex[:8]}@example.com",
        password_hash="hash",
        name="Schema Tester",
    )
    db_session.add(user)
    await db_session.flush()

    stats = UserStats(user_id=user.id, last_activity_date=date.today())
    db_session.add(stats)

    ach1 = UserAchievement(user_id=user.id, achievement_key="first_book")
    db_session.add(ach1)
    await db_session.flush()

    ach2 = UserAchievement(user_id=user.id, achievement_key="first_book")
    db_session.add(ach2)
    with pytest.raises(IntegrityError):
        await db_session.flush()
    await db_session.rollback()
