from datetime import UTC, datetime, timedelta
import uuid

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    Book,
    Library,
    PomodoroSession,
    StudyCard,
    StudyReviewLog,
    User,
    UserStudyPreference,
)
from app.modules.gamification.service import record_gamification_event
from app.modules.study.schemas import (
    PomodoroCompleteRequest,
    PomodoroSessionOut,
    PomodoroSummaryOut,
    StudyCardCreateRequest,
    StudyCardOut,
    StudyPreferencesOut,
    StudyPreferencesUpdateRequest,
    StudyReviewOut,
)
from app.modules.study.sm2 import calculate_next_sm2
from app.plans import PlanLimitExceededError, get_plan_limits


def _to_card_out(card: StudyCard) -> StudyCardOut:
    return StudyCardOut(
        id=card.id,
        book_id=card.book_id,
        heading_context=card.heading_context,
        prompt=card.prompt,
        answer=card.answer,
        card_type=card.card_type,
        ease_factor=card.ease_factor,
        interval_days=card.interval_days,
        repetitions=card.repetitions,
        next_review_at=card.next_review_at,
        last_reviewed_at=card.last_reviewed_at,
        created_at=card.created_at,
    )


async def _verify_owned_book(
    db: AsyncSession, user_id: uuid.UUID, book_id: uuid.UUID | None
) -> None:
    if book_id is None:
        return
    stmt = (
        select(Book.id)
        .join(Library, Book.library_id == Library.id)
        .where(Book.id == book_id, Library.user_id == user_id)
    )
    row = (await db.execute(stmt)).scalar_one_or_none()
    if row is None:
        raise HTTPException(status_code=404, detail="Livro não encontrado.")


async def complete_pomodoro_session(
    db: AsyncSession, user: User, payload: PomodoroCompleteRequest
) -> PomodoroSessionOut:
    """Persist a completed Pomodoro session and award gamification XP."""
    await _verify_owned_book(db, user.id, payload.book_id)
    session_obj = PomodoroSession(
        user_id=user.id,
        book_id=payload.book_id,
        duration_minutes=payload.duration_minutes,
        notes=payload.notes.strip() if payload.notes else None,
    )
    db.add(session_obj)
    await db.flush()

    gamification = await record_gamification_event(db, user.id, "pomodoro_completed")
    await db.commit()
    await db.refresh(session_obj)

    return PomodoroSessionOut(
        id=session_obj.id,
        book_id=session_obj.book_id,
        duration_minutes=session_obj.duration_minutes,
        completed_at=session_obj.completed_at,
        notes=session_obj.notes,
        gamification=gamification,
    )


async def get_pomodoro_summary(db: AsyncSession, user_id: uuid.UUID) -> PomodoroSummaryOut:
    """Return total and last-7-days Pomodoro session counts and minutes."""
    now = datetime.now(UTC)
    week_ago = now - timedelta(days=7)

    total_row = (
        await db.execute(
            select(
                func.count(PomodoroSession.id),
                func.coalesce(func.sum(PomodoroSession.duration_minutes), 0),
            ).where(PomodoroSession.user_id == user_id)
        )
    ).one()

    week_row = (
        await db.execute(
            select(
                func.count(PomodoroSession.id),
                func.coalesce(func.sum(PomodoroSession.duration_minutes), 0),
            ).where(
                PomodoroSession.user_id == user_id,
                PomodoroSession.completed_at >= week_ago,
            )
        )
    ).one()

    return PomodoroSummaryOut(
        total_sessions=int(total_row[0] or 0),
        total_minutes=int(total_row[1] or 0),
        week_sessions=int(week_row[0] or 0),
        week_minutes=int(week_row[1] or 0),
    )


async def list_study_cards(
    db: AsyncSession, user_id: uuid.UUID, due_only: bool = False
) -> list[StudyCardOut]:
    """List study cards owned by the user, optionally filtered to due cards."""
    stmt = select(StudyCard).where(StudyCard.user_id == user_id)
    if due_only:
        stmt = stmt.where(StudyCard.next_review_at <= datetime.now(UTC))
    stmt = stmt.order_by(StudyCard.next_review_at.asc(), StudyCard.created_at.asc())
    cards = (await db.execute(stmt)).scalars().all()
    return [_to_card_out(c) for c in cards]


async def create_study_card(
    db: AsyncSession, user: User, payload: StudyCardCreateRequest
) -> StudyCardOut:
    """Create a new study card enforcing plan quota and book ownership."""
    await _verify_owned_book(db, user.id, payload.book_id)
    limits = get_plan_limits(user.plan_tier)
    current_count = int(
        (
            await db.execute(
                select(func.count(StudyCard.id)).where(StudyCard.user_id == user.id)
            )
        ).scalar_one()
        or 0
    )
    if current_count >= limits.max_study_cards:
        raise PlanLimitExceededError(
            resource="study_cards",
            limit=limits.max_study_cards,
            current_plan=user.plan_tier,
        )

    card = StudyCard(
        user_id=user.id,
        book_id=payload.book_id,
        heading_context=payload.heading_context.strip() if payload.heading_context else None,
        prompt=payload.prompt.strip(),
        answer=payload.answer.strip(),
        card_type=payload.card_type,
        next_review_at=datetime.now(UTC),
    )
    db.add(card)
    await db.commit()
    await db.refresh(card)
    return _to_card_out(card)


async def get_owned_study_card(
    db: AsyncSession,
    user_id: uuid.UUID,
    card_id: uuid.UUID,
    *,
    for_update: bool = False,
) -> StudyCard:
    """Fetch a study card verifying strict ownership."""
    stmt = select(StudyCard).where(StudyCard.id == card_id, StudyCard.user_id == user_id)
    if for_update:
        stmt = stmt.with_for_update()
    card = (await db.execute(stmt)).scalar_one_or_none()
    if card is None:
        raise HTTPException(status_code=404, detail="Card de estudo não encontrado.")
    return card


async def delete_study_card(
    db: AsyncSession, user_id: uuid.UUID, card_id: uuid.UUID
) -> None:
    """Delete a study card owned by the user."""
    card = await get_owned_study_card(db, user_id, card_id)
    await db.delete(card)
    await db.commit()


async def review_study_card(
    db: AsyncSession, user: User, card_id: uuid.UUID, quality: int
) -> StudyReviewOut:
    """Apply SM-2 scheduling to a card, log the review, and award gamification XP."""
    card = await get_owned_study_card(db, user.id, card_id, for_update=True)
    now = datetime.now(UTC)
    sm2 = calculate_next_sm2(
        ease_factor=card.ease_factor,
        interval_days=card.interval_days,
        repetitions=card.repetitions,
        quality=quality,
        now=now,
    )
    card.ease_factor = sm2.ease_factor
    card.interval_days = sm2.interval_days
    card.repetitions = sm2.repetitions
    card.next_review_at = sm2.next_review_at
    card.last_reviewed_at = now

    log = StudyReviewLog(
        card_id=card.id,
        user_id=user.id,
        quality=quality,
        reviewed_at=now,
    )
    db.add(log)
    await db.flush()

    gamification = await record_gamification_event(db, user.id, "review_completed")
    await db.commit()
    await db.refresh(card)

    return StudyReviewOut(card=_to_card_out(card), gamification=gamification)


async def _ensure_preferences_row(
    db: AsyncSession, user_id: uuid.UUID, *, for_update: bool = False
) -> UserStudyPreference:
    await db.execute(
        pg_insert(UserStudyPreference)
        .values(user_id=user_id)
        .on_conflict_do_nothing(index_elements=["user_id"])
    )
    stmt = select(UserStudyPreference).where(UserStudyPreference.user_id == user_id)
    if for_update:
        stmt = stmt.with_for_update()
    return (await db.execute(stmt)).scalar_one()


async def get_or_create_study_preferences(
    db: AsyncSession, user_id: uuid.UUID
) -> StudyPreferencesOut:
    """Return user study preferences, creating defaults if absent."""
    pref = await _ensure_preferences_row(db, user_id)
    await db.commit()
    return StudyPreferencesOut(
        pomodoro_focus_min=pref.pomodoro_focus_min,
        pomodoro_short_break_min=pref.pomodoro_short_break_min,
        pomodoro_long_break_min=pref.pomodoro_long_break_min,
        email_reminders_enabled=pref.email_reminders_enabled,
        reminder_hour_utc=pref.reminder_hour_utc,
    )


async def update_study_preferences(
    db: AsyncSession, user_id: uuid.UUID, payload: StudyPreferencesUpdateRequest
) -> StudyPreferencesOut:
    """Update user study preferences."""
    pref = await _ensure_preferences_row(db, user_id, for_update=True)

    for field in (
        "pomodoro_focus_min",
        "pomodoro_short_break_min",
        "pomodoro_long_break_min",
        "email_reminders_enabled",
        "reminder_hour_utc",
    ):
        value = getattr(payload, field)
        if value is not None:
            setattr(pref, field, value)

    await db.commit()
    await db.refresh(pref)
    return StudyPreferencesOut(
        pomodoro_focus_min=pref.pomodoro_focus_min,
        pomodoro_short_break_min=pref.pomodoro_short_break_min,
        pomodoro_long_break_min=pref.pomodoro_long_break_min,
        email_reminders_enabled=pref.email_reminders_enabled,
        reminder_hour_utc=pref.reminder_hour_utc,
    )
