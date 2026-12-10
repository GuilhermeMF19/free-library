import asyncio
from datetime import UTC, datetime
from email.message import EmailMessage
import logging
import smtplib

from sqlalchemy import func, select

from app.config import Settings, get_settings
from app.database import async_session_factory
from app.models import StudyCard, User, UserStudyPreference

logger = logging.getLogger(__name__)


def _send_smtp_email(settings: Settings, to_email: str, subject: str, body: str) -> None:
    """Send a single plain-text email synchronously via SMTP."""
    if not settings.smtp_host:
        return
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = settings.smtp_from or settings.smtp_user or "noreply@biblioteca.local"
    msg["To"] = to_email
    msg.set_content(body)

    smtp_cls = smtplib.SMTP_SSL if settings.smtp_port == 465 else smtplib.SMTP
    with smtp_cls(settings.smtp_host, settings.smtp_port, timeout=15) as server:
        server.ehlo()
        if settings.smtp_port != 465:
            if settings.smtp_user and settings.smtp_password:
                server.starttls()
                server.ehlo()
            elif settings.smtp_port in (587, 25):
                try:
                    server.starttls()
                    server.ehlo()
                except smtplib.SMTPException:
                    pass
        if settings.smtp_user and settings.smtp_password:
            server.login(settings.smtp_user, settings.smtp_password)
        server.send_message(msg)


class ReminderScheduler:
    """Lightweight hourly background task that sends daily SMTP study reminders when configured."""

    def __init__(self, settings: Settings | None = None, interval_seconds: int = 3600) -> None:
        self.settings = settings or get_settings()
        self.interval_seconds = interval_seconds
        self._task: asyncio.Task[None] | None = None
        self._stop_event = asyncio.Event()

    def start(self) -> None:
        """Start the background reminder loop if not already running."""
        if self._task is not None:
            return
        self._stop_event.clear()
        self._task = asyncio.create_task(self._loop(), name="study-reminder-scheduler")

    async def stop(self) -> None:
        """Stop the background reminder loop cleanly."""
        if self._task is None:
            return
        self._stop_event.set()
        self._task.cancel()
        try:
            await self._task
        except asyncio.CancelledError:
            pass
        self._task = None

    async def _loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                await self.run_once()
            except Exception:
                logger.exception("Error while running study reminder scheduler")
            try:
                await asyncio.wait_for(self._stop_event.wait(), timeout=self.interval_seconds)
            except TimeoutError:
                continue

    async def run_once(self) -> int:
        """Send at most one daily digest email per eligible user with due cards."""
        if not self.settings.smtp_host:
            return 0

        now = datetime.now(UTC)
        today = now.date()
        sent_count = 0

        async with async_session_factory() as db:
            stmt = (
                select(UserStudyPreference, User)
                .join(User, User.id == UserStudyPreference.user_id)
                .where(
                    UserStudyPreference.email_reminders_enabled.is_(True),
                    UserStudyPreference.reminder_hour_utc <= now.hour,
                )
            )
            rows = (await db.execute(stmt)).all()
            for pref, user in rows:
                if (
                    pref.last_reminder_sent_at
                    and pref.last_reminder_sent_at.astimezone(UTC).date() == today
                ):
                    continue

                due_count = int(
                    (
                        await db.execute(
                            select(func.count(StudyCard.id)).where(
                                StudyCard.user_id == user.id,
                                StudyCard.next_review_at <= now,
                            )
                        )
                    ).scalar_one()
                    or 0
                )
                if due_count == 0:
                    continue

                subject = f"Biblioteca Digital: {due_count} revisão(ões) aguardando você"
                body = (
                    f"Olá, {user.name}!\n\n"
                    f"Você tem {due_count} card(s) de revisão espaçada vencidos hoje.\n"
                    f"Acesse sua sessão de estudo: {self.settings.frontend_url.rstrip('/')}/estudo\n"
                )
                try:
                    await asyncio.to_thread(
                        _send_smtp_email, self.settings, user.email, subject, body
                    )
                    pref.last_reminder_sent_at = now
                    await db.commit()
                    sent_count += 1
                except Exception:
                    await db.rollback()
                    logger.warning("Failed to send study reminder to user %s", user.id)

        return sent_count
