import logging
import math
import uuid
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import UserAchievement, UserStats
from app.modules.gamification.catalog import (
    ACHIEVEMENTS,
    ACHIEVEMENTS_BY_KEY,
    ELO_TIERS,
    EVENT_BASE_XP,
    EloTierInfo,
)
from app.modules.gamification.schemas import (
    AchievementOut,
    EloOut,
    GamificationEventResult,
    GamificationSummaryOut,
)


def calculate_level(xp: int) -> int:
    """Compute progressive level from total XP: level = 1 + floor(sqrt(xp / 100))."""
    return 1 + math.isqrt(max(0, xp) // 100)


def xp_for_level(level: int) -> int:
    """Return the minimum cumulative XP required to reach `level`."""
    if level <= 1:
        return 0
    return ((level - 1) ** 2) * 100


def get_elo_for_level(level: int) -> EloTierInfo:
    """Return the Elo tier matching the given level."""
    for tier in ELO_TIERS:
        if tier.max_level is None or level <= tier.max_level:
            return tier
    return ELO_TIERS[-1]


def _elo_to_out(tier: EloTierInfo) -> EloOut:
    return EloOut(
        key=tier.key,
        label=tier.label,
        min_level=tier.min_level,
        max_level=tier.max_level,
        color=tier.color,
    )


async def _get_or_create_stats_locked(
    db: AsyncSession, user_id: uuid.UUID
) -> UserStats:
    await db.execute(
        pg_insert(UserStats)
        .values(user_id=user_id)
        .on_conflict_do_nothing(index_elements=["user_id"])
    )
    result = await db.execute(
        select(UserStats).where(UserStats.user_id == user_id).with_for_update()
    )
    return result.scalar_one()


def _update_streak(stats: UserStats, activity_date: date) -> None:
    if stats.last_activity_date is None:
        stats.current_streak_days = 1
    elif stats.last_activity_date == activity_date:
        # Same day activity does not double-count streak
        if stats.current_streak_days == 0:
            stats.current_streak_days = 1
    elif stats.last_activity_date == activity_date - timedelta(days=1):
        stats.current_streak_days += 1
    else:
        stats.current_streak_days = 1

    stats.last_activity_date = activity_date
    if stats.current_streak_days > stats.longest_streak_days:
        stats.longest_streak_days = stats.current_streak_days


def _evaluate_unlocked_keys(stats: UserStats, event_type: str) -> list[str]:
    candidates: list[str] = []
    if stats.total_books_created >= 1:
        candidates.append("first_book")
    if stats.total_books_created >= 5:
        candidates.append("collector_5")
    if stats.total_books_created >= 15:
        candidates.append("collector_15")
    if event_type == "customizer":
        candidates.append("customizer")
    if event_type == "library_shared":
        candidates.append("knowledge_sharer")
    if event_type == "profile_completed":
        candidates.append("profile_ready")
    if stats.longest_streak_days >= 3:
        candidates.append("streak_3")
    if stats.longest_streak_days >= 7:
        candidates.append("streak_7")
    if stats.total_pomodoros_completed >= 1:
        candidates.append("pomodoro_1")
    if stats.total_pomodoros_completed >= 10:
        candidates.append("pomodoro_10")
    if stats.total_reviews_completed >= 10:
        candidates.append("review_10")
    if stats.total_reviews_completed >= 50:
        candidates.append("review_50")
    return candidates


async def record_gamification_event(
    db: AsyncSession,
    user_id: uuid.UUID,
    event_type: str,
    xp_delta: int = 0,
    *,
    today: date | None = None,
) -> GamificationEventResult:
    """Record a user activity event, update XP/level/elo/streak, and unlock achievements."""
    activity_date = today or date.today()
    stats = await _get_or_create_stats_locked(db, user_id)

    previous_level = stats.level
    previous_elo = get_elo_for_level(previous_level)

    if event_type in ("book_created", "book_imported"):
        stats.total_books_created += 1
    elif event_type == "pomodoro_completed":
        stats.total_pomodoros_completed += 1
    elif event_type == "review_completed":
        stats.total_reviews_completed += 1

    _update_streak(stats, activity_date)

    base_xp = xp_delta if xp_delta > 0 else EVENT_BASE_XP.get(event_type, 0)
    gained_xp = base_xp

    existing_rows = await db.execute(
        select(UserAchievement).where(UserAchievement.user_id == user_id)
    )
    existing_by_key = {row.achievement_key: row for row in existing_rows.scalars().all()}

    newly_unlocked: list[AchievementOut] = []
    for key in _evaluate_unlocked_keys(stats, event_type):
        if key in existing_by_key:
            continue
        defn = ACHIEVEMENTS_BY_KEY[key]
        insert_res = await db.execute(
            pg_insert(UserAchievement)
            .values(id=uuid.uuid4(), user_id=user_id, achievement_key=key)
            .on_conflict_do_nothing(
                constraint="uq_user_achievements_user_id_achievement_key"
            )
        )
        if insert_res.rowcount == 0:
            continue
        gained_xp += defn.xp_reward
        newly_unlocked.append(
            AchievementOut(
                key=defn.key,
                title=defn.title,
                description=defn.description,
                xp_reward=defn.xp_reward,
                icon=defn.icon,
                category=defn.category,
                unlocked=True,
                unlocked_at=None,
                progress=defn.target_count,
                target=defn.target_count,
            )
        )

    stats.xp += gained_xp
    stats.level = calculate_level(stats.xp)
    await db.flush()

    new_elo_tier = get_elo_for_level(stats.level)
    leveled_up = stats.level > previous_level
    elo_changed = new_elo_tier.key != previous_elo.key

    return GamificationEventResult(
        xp_gained=gained_xp,
        total_xp=stats.xp,
        level=stats.level,
        leveled_up=leveled_up,
        new_elo=_elo_to_out(new_elo_tier) if elo_changed else None,
        unlocked_achievements=newly_unlocked,
    )


def _achievement_progress(key: str, stats: UserStats, unlocked: bool) -> int:
    if unlocked:
        return ACHIEVEMENTS_BY_KEY[key].target_count
    if key in ("first_book", "collector_5", "collector_15"):
        return stats.total_books_created
    if key in ("streak_3", "streak_7"):
        return stats.longest_streak_days
    if key in ("pomodoro_1", "pomodoro_10"):
        return stats.total_pomodoros_completed
    if key in ("review_10", "review_50"):
        return stats.total_reviews_completed
    return 0


async def get_user_gamification_summary(
    db: AsyncSession,
    user_id: uuid.UUID,
) -> GamificationSummaryOut:
    """Return full gamification summary without mutating the database."""
    stats_res = await db.execute(
        select(UserStats).where(UserStats.user_id == user_id)
    )
    stats = stats_res.scalar_one_or_none() or UserStats(
        user_id=user_id,
        xp=0,
        level=1,
        current_streak_days=0,
        longest_streak_days=0,
        last_activity_date=None,
        total_books_created=0,
        total_pomodoros_completed=0,
        total_reviews_completed=0,
    )
    rows = await db.execute(
        select(UserAchievement).where(UserAchievement.user_id == user_id)
    )
    unlocked_map = {row.achievement_key: row.unlocked_at for row in rows.scalars().all()}

    elo = get_elo_for_level(stats.level)
    achievements_out = [
        AchievementOut(
            key=defn.key,
            title=defn.title,
            description=defn.description,
            xp_reward=defn.xp_reward,
            icon=defn.icon,
            category=defn.category,
            unlocked=defn.key in unlocked_map,
            unlocked_at=unlocked_map.get(defn.key),
            progress=min(
                defn.target_count,
                _achievement_progress(defn.key, stats, defn.key in unlocked_map),
            ),
            target=defn.target_count,
        )
        for defn in ACHIEVEMENTS
    ]

    return GamificationSummaryOut(
        xp=stats.xp,
        level=stats.level,
        current_level_xp=xp_for_level(stats.level),
        next_level_xp=xp_for_level(stats.level + 1),
        elo=_elo_to_out(elo),
        current_streak_days=stats.current_streak_days,
        longest_streak_days=stats.longest_streak_days,
        last_activity_date=stats.last_activity_date,
        total_books_created=stats.total_books_created,
        total_pomodoros_completed=stats.total_pomodoros_completed,
        total_reviews_completed=stats.total_reviews_completed,
        achievements=achievements_out,
    )


_logger = logging.getLogger(__name__)


async def safe_record_gamification_event(
    db: AsyncSession,
    user_id: uuid.UUID,
    event_type: str,
) -> GamificationEventResult | None:
    """Record a gamification event and commit without ever failing the caller."""
    try:
        result = await record_gamification_event(db, user_id, event_type)
        await db.commit()
        return result
    except Exception:
        _logger.exception("Gamification event '%s' failed for user %s", event_type, user_id)
        try:
            await db.rollback()
        except Exception:
            pass
        return None
