from datetime import datetime
from typing import Literal
import uuid

from pydantic import BaseModel, Field

from app.modules.gamification.schemas import GamificationEventResult


class PomodoroCompleteRequest(BaseModel):
    duration_minutes: int = Field(ge=1, le=180)
    book_id: uuid.UUID | None = None
    notes: str | None = Field(default=None, max_length=300)


class PomodoroSessionOut(BaseModel):
    id: uuid.UUID
    book_id: uuid.UUID | None
    duration_minutes: int
    completed_at: datetime
    notes: str | None
    gamification: GamificationEventResult


class PomodoroSummaryOut(BaseModel):
    total_sessions: int
    total_minutes: int
    week_sessions: int
    week_minutes: int


class StudyCardCreateRequest(BaseModel):
    book_id: uuid.UUID | None = None
    heading_context: str | None = Field(default=None, max_length=500)
    prompt: str = Field(min_length=1, max_length=4000)
    answer: str = Field(min_length=1, max_length=8000)
    card_type: Literal["flashcard", "open_question"] = "flashcard"


class StudyCardOut(BaseModel):
    id: uuid.UUID
    book_id: uuid.UUID | None
    heading_context: str | None
    prompt: str
    answer: str
    card_type: str
    ease_factor: float
    interval_days: int
    repetitions: int
    next_review_at: datetime
    last_reviewed_at: datetime | None
    created_at: datetime


class StudyReviewRequest(BaseModel):
    quality: int = Field(ge=0, le=5)


class StudyReviewOut(BaseModel):
    card: StudyCardOut
    gamification: GamificationEventResult


class StudyPreferencesOut(BaseModel):
    pomodoro_focus_min: int
    pomodoro_short_break_min: int
    pomodoro_long_break_min: int
    email_reminders_enabled: bool
    reminder_hour_utc: int


class StudyPreferencesUpdateRequest(BaseModel):
    pomodoro_focus_min: int | None = Field(default=None, ge=5, le=120)
    pomodoro_short_break_min: int | None = Field(default=None, ge=1, le=30)
    pomodoro_long_break_min: int | None = Field(default=None, ge=5, le=60)
    email_reminders_enabled: bool | None = None
    reminder_hour_utc: int | None = Field(default=None, ge=0, le=23)
