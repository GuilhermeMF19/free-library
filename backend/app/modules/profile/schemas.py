from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.modules.gamification.schemas import AchievementOut, EloOut


class ProfileUpdateRequest(BaseModel):
    """Payload for updating authenticated user's profile fields."""

    name: str | None = Field(default=None, min_length=1, max_length=255)
    bio: str | None = Field(default=None, max_length=400)


class ProfileStatsOut(BaseModel):
    """Gamification stats nested inside ProfileResponse."""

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


class ProfileResponse(BaseModel):
    """Full user profile including stats and achievements."""

    id: UUID
    email: str
    name: str
    bio: str | None = None
    avatar_url: str | None = None
    plan_tier: Literal["free", "premium"]
    created_at: datetime
    stats: ProfileStatsOut
    achievements: list[AchievementOut]
