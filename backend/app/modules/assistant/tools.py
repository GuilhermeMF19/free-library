from datetime import UTC, datetime, timedelta
import json
import re
from typing import Any
import uuid

from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Book, Library, StudyCard, User
from app.modules.assistant.schemas import ClientActionOut, ToolResultOut
from app.plans import get_plan_limits
from app.services.embeddings import EmbeddingProvider
from app.services.search import hybrid_search

_JSON_BLOCK_RE = re.compile(r"```(?:json)?\s*(\{.*?\})\s*```", re.DOTALL)


class SearchLibraryArgs(BaseModel):
    query: str = Field(min_length=1, max_length=300)


class GenerateStudyCardsArgs(BaseModel):
    book_id: uuid.UUID
    count: int = Field(default=3, ge=1, le=5)


class ScheduleReviewArgs(BaseModel):
    card_id: uuid.UUID
    days_from_now: int = Field(default=1, ge=1, le=365)


class StartPomodoroArgs(BaseModel):
    minutes: int = Field(default=25, ge=1, le=180)
    book_id: uuid.UUID | None = None


SUPPORTED_TOOLS = {
    "search_library",
    "generate_study_cards",
    "schedule_review",
    "start_pomodoro",
}


def extract_tool_call(raw_text: str) -> tuple[str, dict[str, Any]] | None:
    """Safely extract a structured tool call JSON from an LLM reply, or return None."""
    text = raw_text.strip()
    candidate = text
    match = _JSON_BLOCK_RE.search(text)
    if match:
        candidate = match.group(1).strip()
    elif not (text.startswith("{") and text.endswith("}")):
        return None

    try:
        parsed = json.loads(candidate)
    except json.JSONDecodeError:
        return None

    if not isinstance(parsed, dict):
        return None
    tool_name = parsed.get("tool")
    args = parsed.get("args", {})
    if not isinstance(tool_name, str) or tool_name not in SUPPORTED_TOOLS:
        return None
    if not isinstance(args, dict):
        return None
    return tool_name, args


def generate_cards_heuristic(
    book_title: str, content_md: str, count: int
) -> list[tuple[str | None, str, str]]:
    """Build Active Recall question/answer pairs from Markdown headings and paragraphs."""
    sections: list[tuple[str | None, str]] = []
    current_heading: str | None = None
    buffer: list[str] = []

    for line in content_md.splitlines():
        stripped = line.strip()
        if stripped.startswith("#"):
            if buffer:
                sections.append((current_heading, " ".join(buffer).strip()))
                buffer = []
            current_heading = stripped.lstrip("#").strip()[:200] or None
        elif stripped:
            buffer.append(stripped)

    if buffer:
        sections.append((current_heading, " ".join(buffer).strip()))

    cards: list[tuple[str | None, str, str]] = []
    for heading, body in sections:
        if not body:
            continue
        topic = heading or book_title
        prompt = f"Explique com suas palavras o conceito principal de '{topic}' ({book_title})."
        answer = body[:800]
        cards.append((heading, prompt, answer))
        if len(cards) >= count:
            break

    if not cards:
        cards.append(
            (
                None,
                f"Quais são os pontos-chave do livro '{book_title}'?",
                (content_md.strip() or book_title)[:800],
            )
        )
    return cards[:count]


async def create_cards_for_owned_book(
    db: AsyncSession,
    user: User,
    book_id: uuid.UUID,
    count: int,
) -> tuple[list[StudyCard], str | None]:
    """Create up to `count` Active Recall cards for a book owned by `user`."""
    book = (
        await db.execute(
            select(Book)
            .join(Library, Book.library_id == Library.id)
            .where(Book.id == book_id, Library.user_id == user.id)
        )
    ).scalar_one_or_none()
    if book is None:
        return [], "Livro não encontrado ou não pertence a você."

    limits = get_plan_limits(user.plan_tier)
    existing_count = int(
        (
            await db.execute(
                select(func.count(StudyCard.id)).where(StudyCard.user_id == user.id)
            )
        ).scalar_one()
        or 0
    )
    available_slots = max(0, limits.max_study_cards - existing_count)
    if available_slots == 0:
        return [], f"Limite de {limits.max_study_cards} cards do plano atingido."

    target_count = min(count, 5, available_slots)
    pairs = generate_cards_heuristic(book.title, book.content_md, target_count)
    now = datetime.now(UTC)
    created: list[StudyCard] = []
    for heading, prompt, answer in pairs:
        card = StudyCard(
            user_id=user.id,
            book_id=book.id,
            heading_context=heading,
            prompt=prompt,
            answer=answer,
            card_type="open_question",
            next_review_at=now,
        )
        db.add(card)
        created.append(card)

    await db.commit()
    for card in created:
        await db.refresh(card)
    return created, None


async def execute_tool_call(
    db: AsyncSession,
    user: User,
    library_id: uuid.UUID,
    embedding_provider: EmbeddingProvider | None,
    tool_name: str,
    raw_args: dict[str, Any],
) -> tuple[ToolResultOut, ClientActionOut | None, str]:
    """Validate and execute a single structured assistant tool scoped strictly to `user`."""
    try:
        if tool_name == "search_library":
            args = SearchLibraryArgs.model_validate(raw_args)
            hits = await hybrid_search(
                db, library_id, args.query, embedding_provider, limit=3
            )
            summary = f"Encontrei {len(hits)} trecho(s) relevante(s) na sua biblioteca."
            if hits:
                top_titles = ", ".join(h.title for h in hits[:3])
                summary = f"{summary} Principais livros: {top_titles}."
            return (
                ToolResultOut(
                    tool=tool_name,
                    ok=True,
                    message=summary,
                    data={
                        "count": len(hits),
                        "hits": [
                            {
                                "book_id": str(h.book_id),
                                "title": h.title,
                                "heading_context": h.heading_context,
                                "highlight": h.highlight,
                                "score": h.score,
                            }
                            for h in hits
                        ],
                    },
                ),
                None,
                summary,
            )

        if tool_name == "generate_study_cards":
            args = GenerateStudyCardsArgs.model_validate(raw_args)
            created, err = await create_cards_for_owned_book(
                db, user, args.book_id, args.count
            )
            if err is not None:
                return (
                    ToolResultOut(tool=tool_name, ok=False, message=err),
                    None,
                    err,
                )
            msg = f"Criei {len(created)} card(s) de Active Recall para sua fila de revisão."
            return (
                ToolResultOut(
                    tool=tool_name,
                    ok=True,
                    message=msg,
                    data={"card_ids": [str(c.id) for c in created]},
                ),
                None,
                msg,
            )

        if tool_name == "schedule_review":
            args = ScheduleReviewArgs.model_validate(raw_args)
            card = (
                await db.execute(
                    select(StudyCard).where(
                        StudyCard.id == args.card_id, StudyCard.user_id == user.id
                    )
                )
            ).scalar_one_or_none()
            if card is None:
                err = "Card de estudo não encontrado."
                return ToolResultOut(tool=tool_name, ok=False, message=err), None, err
            card.next_review_at = datetime.now(UTC) + timedelta(days=args.days_from_now)
            await db.commit()
            ics_url = f"/api/study/cards/{card.id}/calendar.ics"
            msg = f"Revisão agendada para daqui a {args.days_from_now} dia(s)."
            return (
                ToolResultOut(
                    tool=tool_name,
                    ok=True,
                    message=msg,
                    data={
                        "card_id": str(card.id),
                        "days_from_now": args.days_from_now,
                        "next_review_at": card.next_review_at.isoformat(),
                        "ics_url": ics_url,
                    },
                ),
                None,
                msg,
            )

        if tool_name == "start_pomodoro":
            args = StartPomodoroArgs.model_validate(raw_args)
            if args.book_id is not None:
                owned_book = (
                    await db.execute(
                        select(Book.id)
                        .join(Library, Book.library_id == Library.id)
                        .where(Book.id == args.book_id, Library.user_id == user.id)
                    )
                ).scalar_one_or_none()
                if owned_book is None:
                    err = "Livro não encontrado para vincular ao Pomodoro."
                    return ToolResultOut(tool=tool_name, ok=False, message=err), None, err

            action = ClientActionOut(
                type="START_POMODORO",
                minutes=args.minutes,
                book_id=args.book_id,
            )
            msg = f"Pomodoro de {args.minutes} minuto(s) iniciado!"
            return (
                ToolResultOut(
                    tool=tool_name,
                    ok=True,
                    message=msg,
                    data={"minutes": args.minutes},
                ),
                action,
                msg,
            )
    except ValidationError:
        err = "Parâmetros inválidos para a ferramenta solicitada."
        return ToolResultOut(tool=tool_name, ok=False, message=err), None, err

    err = "Ferramenta desconhecida."
    return ToolResultOut(tool=tool_name, ok=False, message=err), None, err
