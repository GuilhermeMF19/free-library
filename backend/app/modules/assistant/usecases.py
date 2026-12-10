from datetime import UTC, datetime
import logging
import uuid

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Book, Library, User, UserStudyPreference
from app.modules.assistant.schemas import (
    AssistantChatRequest,
    AssistantChatResponse,
    CitationOut,
)
from app.modules.assistant.tools import (
    create_cards_for_owned_book,
    execute_tool_call,
    extract_tool_call,
)
from app.modules.study.schemas import StudyCardOut
from app.modules.study.usecases import _to_card_out
from app.plans import PlanLimitExceededError, get_plan_limits
from app.services.embeddings import EmbeddingProvider
from app.services.llm import LLMProvider
from app.services.search import hybrid_search

logger = logging.getLogger(__name__)

_SYSTEM_PROMPT = (
    "Você é o assistente de estudos da Biblioteca Digital 3D. "
    "Responda em português de forma clara, concisa e baseada nos trechos fornecidos.\n"
    "Se o usuário pedir explicitamente uma ação, responda APENAS com um JSON válido no formato:\n"
    '{"tool": "<nome>", "args": {...}}\n'
    "Ferramentas disponíveis:\n"
    '- search_library: {"query": "..."}\n'
    '- generate_study_cards: {"book_id": "<uuid>", "count": 3}\n'
    '- schedule_review: {"card_id": "<uuid>", "days_from_now": 3}\n'
    '- start_pomodoro: {"minutes": 25, "book_id": null}\n'
)


async def _ensure_daily_ai_quota_available(
    db: AsyncSession, user: User
) -> None:
    limits = get_plan_limits(user.plan_tier)
    today = datetime.now(UTC).date()
    await db.execute(
        pg_insert(UserStudyPreference)
        .values(user_id=user.id, ai_messages_today=0, ai_messages_date=today)
        .on_conflict_do_nothing(index_elements=["user_id"])
    )
    pref = (
        await db.execute(
            select(UserStudyPreference)
            .where(UserStudyPreference.user_id == user.id)
            .with_for_update()
        )
    ).scalar_one()

    if pref.ai_messages_date != today:
        pref.ai_messages_today = 0
        pref.ai_messages_date = today

    if pref.ai_messages_today >= limits.max_daily_ai_messages:
        raise PlanLimitExceededError(
            resource="daily_ai_messages",
            limit=limits.max_daily_ai_messages,
            current_plan=user.plan_tier,
        )


async def _increment_daily_ai_quota(db: AsyncSession, user: User) -> None:
    today = datetime.now(UTC).date()
    pref = (
        await db.execute(
            select(UserStudyPreference)
            .where(UserStudyPreference.user_id == user.id)
            .with_for_update()
        )
    ).scalar_one()
    if pref.ai_messages_date != today:
        pref.ai_messages_today = 0
        pref.ai_messages_date = today
    pref.ai_messages_today += 1
    await db.commit()


async def run_assistant_chat(
    db: AsyncSession,
    user: User,
    payload: AssistantChatRequest,
    llm_provider: LLMProvider,
    embedding_provider: EmbeddingProvider | None,
) -> AssistantChatResponse:
    """Run RAG over the user's library, invoke the free LLM, and execute any tool call."""
    library = (
        await db.execute(select(Library).where(Library.user_id == user.id))
    ).scalar_one_or_none()
    if library is None:
        raise HTTPException(status_code=404, detail="Biblioteca não encontrada.")

    book_context_snippet = ""
    if payload.book_id is not None:
        book = (
            await db.execute(
                select(Book).where(
                    Book.id == payload.book_id, Book.library_id == library.id
                )
            )
        ).scalar_one_or_none()
        if book is None:
            raise HTTPException(status_code=404, detail="Livro não encontrado.")
        book_context_snippet = (
            f"\n[Livro aberto: {book.title} (id={book.id})]\n"
            f"{book.content_md[:900]}\n"
        )

    await _ensure_daily_ai_quota_available(db, user)

    hits = await hybrid_search(
        db, library.id, payload.message, embedding_provider, limit=3
    )
    citations = [
        CitationOut(
            book_id=h.book_id,
            title=h.title,
            heading_context=h.heading_context,
            highlight=h.highlight,
            score=h.score,
        )
        for h in hits
    ]

    rag_blocks = [
        f"- [{h.title}] {h.heading_context or ''}: {h.highlight}" for h in hits
    ]
    rag_text = "\n".join(rag_blocks)[:1500]

    messages: list[dict[str, str]] = [{"role": "system", "content": _SYSTEM_PROMPT}]
    for item in payload.history[-4:]:
        messages.append({"role": item.role, "content": item.content[:400]})

    user_message = payload.message[:1000]
    user_content = user_message
    if rag_text or book_context_snippet:
        user_content = (
            f"Contexto da biblioteca:\n{rag_text}{book_context_snippet}\n\n"
            f"Pergunta do usuário: {user_message}"
        )
    messages.append({"role": "user", "content": user_content})

    try:
        raw_reply = await llm_provider.generate(messages, max_tokens=384, temperature=0.3)
    except FileNotFoundError:
        raw_reply = (
            "Modelo GGUF local não encontrado no servidor. "
            "Configure LLM_MODEL_PATH ou LLM_PROVIDER=openai_compatible para habilitar respostas por IA."
        )
        return AssistantChatResponse(
            reply=raw_reply,
            citations=citations,
            tool_results=[],
            client_action=None,
        )
    except Exception:
        logger.exception("LLM generation failed")
        raw_reply = "Não foi possível gerar uma resposta da IA no momento."
        return AssistantChatResponse(
            reply=raw_reply,
            citations=citations,
            tool_results=[],
            client_action=None,
        )

    await _increment_daily_ai_quota(db, user)

    tool_call = extract_tool_call(raw_reply)
    if tool_call is not None:
        tool_name, args = tool_call
        tool_result, client_action, friendly_reply = await execute_tool_call(
            db, user, library.id, embedding_provider, tool_name, args
        )
        if tool_name == "search_library" and tool_result.ok and not citations:
            for hit_data in tool_result.data.get("hits", []):
                citations.append(
                    CitationOut(
                        book_id=uuid.UUID(hit_data["book_id"]),
                        title=hit_data["title"],
                        heading_context=hit_data.get("heading_context"),
                        highlight=hit_data["highlight"],
                        score=float(hit_data["score"]),
                    )
                )
        return AssistantChatResponse(
            reply=friendly_reply,
            citations=citations,
            tool_results=[tool_result],
            client_action=client_action,
        )

    return AssistantChatResponse(
        reply=raw_reply,
        citations=citations,
        tool_results=[],
        client_action=None,
    )


async def generate_cards_for_book_endpoint(
    db: AsyncSession,
    user: User,
    book_id: uuid.UUID,
    count: int,
) -> list[StudyCardOut]:
    """Generate Active Recall cards for an owned book."""
    created, err = await create_cards_for_owned_book(db, user, book_id, count)
    if err is not None:
        if "Limite" in err:
            limits = get_plan_limits(user.plan_tier)
            raise PlanLimitExceededError(
                resource="study_cards",
                limit=limits.max_study_cards,
                current_plan=user.plan_tier,
            )
        raise HTTPException(status_code=404, detail=err)
    return [_to_card_out(c) for c in created]
