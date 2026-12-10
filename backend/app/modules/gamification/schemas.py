from datetime import date, datetime

from pydantic import BaseModel


class EloOut(BaseModel):
    """Serialized Elo tier information."""

    key: str
    label: str
    min_level: int
    max_level: int | None
    color: str


class AchievementOut(BaseModel):
    """Achievement entry with unlock status and progress."""

    key: str
    title: str
    description: str
    xp_reward: int
    icon: str
    category: str
    unlocked: bool
    unlocked_at: datetime | None = None
    progress: int = 0
    target: int = 1


class GamificationEventResult(BaseModel):
    """Outcome of recording a gamification event."""

    xp_gained: int
    total_xp: int
    level: int
    leveled_up: bool
    new_elo: EloOut | None = None
    unlocked_achievements: list[AchievementOut] = []


class GamificationSummaryOut(BaseModel):
    """Complete gamification state for a user's profile."""

    xp: int
    level: int
    current_level_xp: int
    next_level_xp: int
    elo: EloOut
    current_streak_days: int
    longest_streak_days: int
    last_activity_date: date | None
    total_books_created: int
    total_pomodoros_completed: int
    total_reviews_completed: int
    achievements: list[AchievementOut]
