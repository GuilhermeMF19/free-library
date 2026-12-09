from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.routers.search import get_request_embedding_provider
from app.modules.books.schemas import BookDetailOut
from app.modules.library.schemas import LibraryResponse
from app.modules.search.schemas import SearchResponse
from app.modules.demo.usecases import (
    get_demo_book as get_demo_book_uc,
    get_demo_library as get_demo_library_uc,
    search_demo_library as search_demo_library_uc,
)

router = APIRouter(prefix="/api/demo", tags=["demo"])


@router.get("/library", response_model=LibraryResponse)
async def get_demo_library(
    db: AsyncSession = Depends(get_db),
) -> LibraryResponse:
    """Return the read-only public demo library with room items, shelves, and book summaries."""
    return await get_demo_library_uc(db)


@router.get("/books/{book_id}", response_model=BookDetailOut)
async def get_demo_book(
    book_id: UUID,
    db: AsyncSession = Depends(get_db),
) -> BookDetailOut:
    """Return full Markdown details for a non-private book in the public demo library."""
    return await get_demo_book_uc(db, book_id)


@router.get("/search", response_model=SearchResponse)
async def search_demo_library(
    request: Request,
    q: str = Query(default="", max_length=500),
    limit: int = Query(default=12, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
) -> SearchResponse:
    """Run read-only hybrid search scoped strictly to the public demo library."""
    provider = get_request_embedding_provider(request)
    return await search_demo_library_uc(
        db,
        query=q,
        limit=limit,
        provider=provider,
    )
