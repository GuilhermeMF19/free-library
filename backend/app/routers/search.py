from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import get_current_user
from app.database import get_db
from app.models import User
from app.modules.search.schemas import SearchResponse
from app.services.embeddings import EmbeddingProvider, get_embedding_provider
from app.modules.search.usecases import search_library_books

router = APIRouter(prefix="/api/search", tags=["search"])


def get_request_embedding_provider(request: Request) -> EmbeddingProvider | None:
    """Return the embedding provider registered on app.state or build the configured default."""
    provider = getattr(request.app.state, "embedding_provider", None)
    if provider is not None:
        return provider
    return get_embedding_provider()


@router.get("", response_model=SearchResponse)
async def search_library(
    request: Request,
    q: str = Query(default="", max_length=500),
    limit: int = Query(default=12, ge=1, le=50),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SearchResponse:
    """Search the authenticated user's library using hybrid FTS + pgvector RRF."""
    provider = get_request_embedding_provider(request)
    return await search_library_books(
        db,
        user_id=current_user.id,
        query=q,
        limit=limit,
        provider=provider,
    )
