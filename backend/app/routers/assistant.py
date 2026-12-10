import uuid

from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import get_current_user
from app.database import get_db
from app.models import User
from app.modules.assistant.schemas import (
    AssistantChatRequest,
    AssistantChatResponse,
    GenerateCardsRequest,
    GenerateCardsResponse,
)
from app.modules.assistant.usecases import (
    generate_cards_for_book_endpoint,
    run_assistant_chat,
)
from app.services.llm import get_llm_provider

router = APIRouter(prefix="/api/assistant", tags=["assistant"])


@router.post("/chat", response_model=AssistantChatResponse)
async def assistant_chat(
    payload: AssistantChatRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> AssistantChatResponse:
    """Chat with the free RAG + Tools study assistant."""
    llm_provider = getattr(request.app.state, "llm_provider", None)
    if llm_provider is None:
        llm_provider = get_llm_provider()
        request.app.state.llm_provider = llm_provider
    embedding_provider = getattr(request.app.state, "embedding_provider", None)
    return await run_assistant_chat(
        db=db,
        user=current_user,
        payload=payload,
        llm_provider=llm_provider,
        embedding_provider=embedding_provider,
    )


@router.post(
    "/books/{book_id}/generate-cards", response_model=GenerateCardsResponse
)
async def generate_book_cards(
    book_id: uuid.UUID,
    payload: GenerateCardsRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> GenerateCardsResponse:
    """Generate Active Recall study cards from an owned book."""
    cards = await generate_cards_for_book_endpoint(
        db=db, user=current_user, book_id=book_id, count=payload.count
    )
    return GenerateCardsResponse(cards=cards)
