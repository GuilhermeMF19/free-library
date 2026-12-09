from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.search.schemas import SearchHitOut, SearchResponse
from app.services.embeddings import EmbeddingProvider
from app.services.search import SearchHit, hybrid_search
from app.modules.library.usecases import get_user_library_row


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


async def search_library_books(
    db: AsyncSession,
    *,
    user_id: UUID,
    query: str,
    limit: int,
    provider: EmbeddingProvider | None,
) -> SearchResponse:
    """Search the authenticated user's library using hybrid FTS + pgvector RRF."""
    library = await get_user_library_row(db, user_id)
    hits = await hybrid_search(
        db=db,
        library_id=library.id,
        query=query,
        provider=provider,
        limit=limit,
    )
    return build_search_response(query, hits)
