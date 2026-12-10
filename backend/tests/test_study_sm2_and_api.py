from datetime import UTC, datetime, timedelta
import uuid

from httpx import ASGITransport, AsyncClient
import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from app.database import get_db
from app.main import app
from app.models import StudyReviewLog, UserStats


@pytest.mark.asyncio
async def test_sm2_progression_and_reset_on_lapse() -> None:
    """Verify SM-2 progression (1d -> 6d -> 15d) and reset on quality=0 lapse."""
    from app.modules.study.sm2 import calculate_next_sm2

    now = datetime(2026, 12, 9, 12, 0, tzinfo=UTC)

    step1 = calculate_next_sm2(ease_factor=2.5, interval_days=0, repetitions=0, quality=4, now=now)
    assert step1.repetitions == 1
    assert step1.interval_days == 1
    assert step1.next_review_at == now + timedelta(days=1)

    step2 = calculate_next_sm2(
        ease_factor=step1.ease_factor,
        interval_days=step1.interval_days,
        repetitions=step1.repetitions,
        quality=4,
        now=now,
    )
    assert step2.repetitions == 2
    assert step2.interval_days == 6

    step3 = calculate_next_sm2(
        ease_factor=step2.ease_factor,
        interval_days=step2.interval_days,
        repetitions=step2.repetitions,
        quality=4,
        now=now,
    )
    assert step3.repetitions == 3
    assert step3.interval_days == 15

    # Lapse with quality=0 on a mature card resets repetitions and interval_days=1, EF >= 1.3
    lapse = calculate_next_sm2(
        ease_factor=1.35,
        interval_days=30,
        repetitions=5,
        quality=0,
        now=now,
    )
    assert lapse.repetitions == 0
    assert lapse.interval_days == 1
    assert lapse.ease_factor >= 1.3


async def _register_user(client: AsyncClient, email: str) -> tuple[str, uuid.UUID]:
    res = await client.post(
        "/api/auth/register",
        json={
            "email": email,
            "password": "Password123!",
            "password_confirm": "Password123!",
            "name": "Estudante",
        },
    )
    assert res.status_code == 201, res.text
    data = res.json()
    return data["access_token"], uuid.UUID(data["user"]["id"])


@pytest.mark.asyncio
async def test_pomodoro_completion_persists_and_awards_gamification_xp(
    db_session: AsyncSession,
) -> None:
    """Completing a Pomodoro session persists it, returns summary, and awards XP."""
    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            token, user_id = await _register_user(client, f"pomo-{uuid.uuid4().hex[:8]}@example.com")
            headers = {"Authorization": f"Bearer {token}"}

            res = await client.post(
                "/api/study/pomodoro",
                json={"duration_minutes": 25, "notes": "Revisão de História"},
                headers=headers,
            )
            assert res.status_code == 201, res.text
            body = res.json()
            assert body["duration_minutes"] == 25
            assert body["gamification"]["xp_gained"] >= 20

            summary = await client.get("/api/study/pomodoro/summary", headers=headers)
            assert summary.status_code == 200
            s_data = summary.json()
            assert s_data["total_sessions"] == 1
            assert s_data["total_minutes"] == 25

            stats = (
                await db_session.execute(select(UserStats).where(UserStats.user_id == user_id))
            ).scalar_one()
            assert stats.total_pomodoros_completed == 1
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_due_cards_review_flow_updates_next_review_and_logs_review(
    db_session: AsyncSession,
) -> None:
    """Creating a card, fetching due queue, and reviewing updates SM-2 state and logs."""
    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            token, user_id = await _register_user(client, f"sm2-{uuid.uuid4().hex[:8]}@example.com")
            headers = {"Authorization": f"Bearer {token}"}

            create_res = await client.post(
                "/api/study/cards",
                json={
                    "prompt": "O que é Active Recall?",
                    "answer": "Recuperar informação da memória ativamente sem consultar o texto.",
                    "card_type": "flashcard",
                },
                headers=headers,
            )
            assert create_res.status_code == 201, create_res.text
            card_id = create_res.json()["id"]

            due_res = await client.get("/api/study/cards/due", headers=headers)
            assert due_res.status_code == 200
            due_cards = due_res.json()
            assert any(c["id"] == card_id for c in due_cards)

            rev_res = await client.post(
                f"/api/study/cards/{card_id}/review",
                json={"quality": 4},
                headers=headers,
            )
            assert rev_res.status_code == 200, rev_res.text
            rev_data = rev_res.json()
            assert rev_data["card"]["repetitions"] == 1
            assert rev_data["card"]["interval_days"] == 1
            assert rev_data["gamification"]["xp_gained"] >= 15

            due_after = await client.get("/api/study/cards/due", headers=headers)
            assert all(c["id"] != card_id for c in due_after.json())

            logs = (
                await db_session.execute(
                    select(StudyReviewLog).where(StudyReviewLog.user_id == user_id)
                )
            ).scalars().all()
            assert len(logs) == 1
            assert logs[0].quality == 4
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_card_ics_export_returns_valid_vcalendar(db_session: AsyncSession) -> None:
    """GET /api/study/cards/{id}/calendar.ics returns RFC 5545 VCALENDAR content."""
    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            token, _ = await _register_user(client, f"ics-{uuid.uuid4().hex[:8]}@example.com")
            headers = {"Authorization": f"Bearer {token}"}

            create_res = await client.post(
                "/api/study/cards",
                json={
                    "prompt": "Qual a fórmula da repetição espaçada SM-2?",
                    "answer": "Intervalos crescentes multiplicados pelo ease factor.",
                    "card_type": "open_question",
                },
                headers=headers,
            )
            card_id = create_res.json()["id"]

            ics_res = await client.get(f"/api/study/cards/{card_id}/calendar.ics", headers=headers)
            assert ics_res.status_code == 200
            assert "text/calendar" in ics_res.headers["content-type"]
            body = ics_res.text
            assert "BEGIN:VCALENDAR" in body
            assert "BEGIN:VEVENT" in body
            assert "END:VCALENDAR" in body
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_reminder_scheduler_skips_cleanly_when_smtp_unconfigured() -> None:
    """ReminderScheduler.run_once returns 0 and does not raise when SMTP_HOST is unset."""
    from app.services.reminders import ReminderScheduler

    scheduler = ReminderScheduler(settings=Settings(smtp_host=None))
    sent = await scheduler.run_once()
    assert sent == 0
