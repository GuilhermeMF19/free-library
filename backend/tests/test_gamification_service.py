import uuid
from datetime import date

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import User
from app.modules.gamification.service import (
    calculate_level,
    get_elo_for_level,
    get_user_gamification_summary,
    record_gamification_event,
)


def test_level_and_elo_progression() -> None:
    """Level formula and 7 Elo tiers map XP thresholds as specified."""
    cases = [
        (0, 1, "iron", "Ferro"),
        (1600, 5, "bronze", "Bronze"),
        (8100, 10, "silver", "Prata"),
        (19600, 15, "gold", "Ouro"),
        (36100, 20, "platinum", "Platina"),
        (57600, 25, "diamond", "Diamante"),
        (84100, 30, "master", "Mestre"),
    ]
    for xp, expected_level, expected_key, expected_label in cases:
        lvl = calculate_level(xp)
        assert lvl == expected_level
        elo = get_elo_for_level(lvl)
        assert elo.key == expected_key
        assert elo.label == expected_label


@pytest.mark.asyncio
async def test_record_book_created_unlocks_first_book_once_and_updates_streak(
    db_session: AsyncSession,
) -> None:
    """Creating two books on the same day increments counter twice, streak once, and first_book once."""
    user = User(
        email=f"gamif-1-{uuid.uuid4().hex[:8]}@example.com",
        password_hash="hash",
        name="Reader One",
    )
    db_session.add(user)
    await db_session.flush()

    day1 = date(2026, 12, 1)
    res1 = await record_gamification_event(
        db_session, user.id, "book_created", today=day1
    )
    assert any(a.key == "first_book" for a in res1.unlocked_achievements)
    assert res1.xp_gained > 0

    res2 = await record_gamification_event(
        db_session, user.id, "book_created", today=day1
    )
    assert not any(a.key == "first_book" for a in res2.unlocked_achievements)

    summary = await get_user_gamification_summary(db_session, user.id)
    assert summary.total_books_created == 2
    assert summary.current_streak_days == 1
    assert summary.longest_streak_days == 1


@pytest.mark.asyncio
async def test_consecutive_days_increment_streak_and_unlock_streak_3(
    db_session: AsyncSession,
) -> None:
    """Three consecutive days of activity unlock streak_3 and add its XP reward."""
    user = User(
        email=f"gamif-2-{uuid.uuid4().hex[:8]}@example.com",
        password_hash="hash",
        name="Streak Tester",
    )
    db_session.add(user)
    await db_session.flush()

    await record_gamification_event(
        db_session, user.id, "book_created", today=date(2026, 12, 1)
    )
    await record_gamification_event(
        db_session, user.id, "customizer", today=date(2026, 12, 2)
    )
    res3 = await record_gamification_event(
        db_session, user.id, "pomodoro_completed", today=date(2026, 12, 3)
    )

    assert any(a.key == "streak_3" for a in res3.unlocked_achievements)
    summary = await get_user_gamification_summary(db_session, user.id)
    assert summary.current_streak_days == 3
    assert summary.longest_streak_days == 3

    # Skipping a day resets current streak to 1 while preserving longest_streak_days
    await record_gamification_event(
        db_session, user.id, "review_completed", today=date(2026, 12, 5)
    )
    summary_after_gap = await get_user_gamification_summary(db_session, user.id)
    assert summary_after_gap.current_streak_days == 1
    assert summary_after_gap.longest_streak_days == 3


@pytest.mark.asyncio
async def test_get_user_gamification_summary_is_readonly_without_stats_row(
    db_session: AsyncSession,
) -> None:
    """Reading summary for a user without UserStats must not insert a row."""
    from sqlalchemy import select
    from app.models import UserStats

    user = User(
        email=f"gamif-ro-{uuid.uuid4().hex[:8]}@example.com",
        password_hash="hash",
        name="Read Only",
    )
    db_session.add(user)
    await db_session.flush()

    summary = await get_user_gamification_summary(db_session, user.id)
    assert summary.level == 1
    assert summary.xp == 0

    row = (
        await db_session.execute(select(UserStats).where(UserStats.user_id == user.id))
    ).scalar_one_or_none()
    assert row is None
