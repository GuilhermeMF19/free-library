from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import get_current_user
from app.database import get_db
from app.models import User
from app.routers.library import _get_user_library
from app.schemas import SearchHitOut, SearchResponse
from app.services.embeddings import EmbeddingProvider, get_embedding_provider
from app.services.search import SearchHit, hybrid_search

router = APIRouter(prefix="/api/search", tags=["search"])


def get_request_embedding_provider(request: Request) -> EmbeddingProvider | None:
    """Return the embedding provider registered on app.state or build the configured default."""
    provider = getattr(request.app.state, "embedding_provider", None)
    if provider is not None:
        return provider
    return get_embedding_provider()


def build_search_response(query: str, hits: list[SearchHit]) -> SearchResponse:
    """Serialize hybrid search hits into the public SearchResponse contract."""
    return SearchResponse(
        query=query,
        total=len(hits),
        hits=[
            SearchHitOut(
                book_id=hit.book_id,
                title=hit.title,
                shelf_id=hit.shelf_id,
                chunk_index=hit.chunk_index,
                heading_context=hit.heading_context,
                highlight=hit.highlight,
                score=hit.score,
                match_type=hit.match_type,
                embedding_status=hit.embedding_status,
            )
            for hit in hits
        ],
    )


@router.get("", response_model=SearchResponse)
async def search_library(
    request: Request,
    q: str = Query(default="", max_length=500),
    limit: int = Query(default=12, ge=1, le=50),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SearchResponse:
    """Search the authenticated user's library using hybrid FTS + pgvector RRF."""
    library = await _get_user_library(db, current_user.id)
    provider = get_request_embedding_provider(request)
    hits = await hybrid_search(
        db=db,
        library_id=library.id,
        query=q,
        provider=provider,
        limit=limit,
    )
    return build_search_response(q, hits)
