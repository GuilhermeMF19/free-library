import uuid

from fastapi import APIRouter, Depends, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import get_current_user
from app.config import get_settings
from app.database import get_db
from app.models import User
from app.modules.study.calendar_ics import build_review_ics
from app.modules.study.schemas import (
    PomodoroCompleteRequest,
    PomodoroSessionOut,
    PomodoroSummaryOut,
    StudyCardCreateRequest,
    StudyCardOut,
    StudyPreferencesOut,
    StudyPreferencesUpdateRequest,
    StudyReviewOut,
    StudyReviewRequest,
)
from app.modules.study.usecases import (
    complete_pomodoro_session,
    create_study_card,
    delete_study_card,
    get_or_create_study_preferences,
    get_owned_study_card,
    get_pomodoro_summary,
    list_study_cards,
    review_study_card,
    update_study_preferences,
)

router = APIRouter(prefix="/api/study", tags=["study"])


@router.post("/pomodoro", response_model=PomodoroSessionOut, status_code=201)
async def complete_pomodoro(
    payload: PomodoroCompleteRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PomodoroSessionOut:
    """Record a completed Pomodoro focus session and award XP."""
    return await complete_pomodoro_session(db, current_user, payload)


@router.get("/pomodoro/summary", response_model=PomodoroSummaryOut)
async def pomodoro_summary(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PomodoroSummaryOut:
    """Return total and weekly Pomodoro statistics for the current user."""
    return await get_pomodoro_summary(db, current_user.id)


@router.get("/cards", response_model=list[StudyCardOut])
async def get_cards(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[StudyCardOut]:
    """List all study cards belonging to the current user."""
    return await list_study_cards(db, current_user.id, due_only=False)


@router.get("/cards/due", response_model=list[StudyCardOut])
async def get_due_cards(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[StudyCardOut]:
    """List study cards currently due for SM-2 review."""
    return await list_study_cards(db, current_user.id, due_only=True)


@router.post("/cards", response_model=StudyCardOut, status_code=201)
async def create_card(
    payload: StudyCardCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> StudyCardOut:
    """Create a new study card within the user's plan quota."""
    return await create_study_card(db, current_user, payload)


@router.delete("/cards/{card_id}", status_code=204)
async def remove_card(
    card_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """Delete an owned study card."""
    await delete_study_card(db, current_user.id, card_id)
    return Response(status_code=204)


@router.post("/cards/{card_id}/review", response_model=StudyReviewOut)
async def review_card(
    card_id: uuid.UUID,
    payload: StudyReviewRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> StudyReviewOut:
    """Submit an SM-2 review quality (0..5) for a study card."""
    return await review_study_card(db, current_user, card_id, payload.quality)


@router.get("/cards/{card_id}/calendar.ics")
async def export_card_ics(
    card_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """Export the card's next review as an RFC 5545 .ics calendar file."""
    card = await get_owned_study_card(db, current_user.id, card_id)
    ics_content = build_review_ics(card, get_settings().frontend_url.rstrip("/"))
    return Response(
        content=ics_content,
        media_type="text/calendar; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="revisao-{card.id}.ics"'
        },
    )


@router.get("/preferences", response_model=StudyPreferencesOut)
async def get_preferences(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> StudyPreferencesOut:
    """Return the user's Pomodoro and email reminder preferences."""
    return await get_or_create_study_preferences(db, current_user.id)


@router.patch("/preferences", response_model=StudyPreferencesOut)
async def patch_preferences(
    payload: StudyPreferencesUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> StudyPreferencesOut:
    """Update the user's Pomodoro and email reminder preferences."""
    return await update_study_preferences(db, current_user.id, payload)
