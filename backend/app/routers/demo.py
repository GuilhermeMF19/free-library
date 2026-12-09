from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import Book, Library, User
from app.routers.library import _build_library_response
from app.routers.search import build_search_response, get_request_embedding_provider
from app.schemas import BookDetailOut, LibraryResponse, SearchResponse
from app.seed import DEMO_PREMIUM_EMAIL
from app.services.search import hybrid_search

router = APIRouter(prefix="/api/demo", tags=["demo"])


async def _get_demo_library(db: AsyncSession) -> Library:
    """Resolve the public demo library or raise HTTP 404 if not yet seeded."""
    primary_res = await db.execute(
        select(Library)
        .join(User, Library.user_id == User.id)
        .where(User.email == DEMO_PREMIUM_EMAIL, Library.visibility == "public")
        .order_by(Library.created_at)
    )
    library = primary_res.scalars().first()
    if library is None:
        fallback_res = await db.execute(
            select(Library)
            .where(Library.visibility == "public")
            .order_by(Library.created_at)
        )
        library = fallback_res.scalars().first()

    if library is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Demo library not found",
        )
    return library


@router.get("/library", response_model=LibraryResponse)
async def get_demo_library(
    db: AsyncSession = Depends(get_db),
) -> LibraryResponse:
    """Return the read-only public demo library with room items, shelves, and book summaries."""
    library = await _get_demo_library(db)
    return await _build_library_response(db, library, exclude_private_books=True)


@router.get("/books/{book_id}", response_model=BookDetailOut)
async def get_demo_book(
    book_id: UUID,
    db: AsyncSession = Depends(get_db),
) -> BookDetailOut:
    """Return full Markdown details for a non-private book in the public demo library."""
    library = await _get_demo_library(db)
    result = await db.execute(
        select(Book).where(
            Book.id == book_id,
            Book.library_id == library.id,
            Book.visibility != "private",
        )
    )
    book = result.scalar_one_or_none()
    if book is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Book not found",
        )
    return BookDetailOut.model_validate(book)


@router.get("/search", response_model=SearchResponse)
async def search_demo_library(
    request: Request,
    q: str = Query(default="", max_length=500),
    limit: int = Query(default=12, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
) -> SearchResponse:
    """Run read-only hybrid search scoped strictly to the public demo library."""
    library = await _get_demo_library(db)
    provider = get_request_embedding_provider(request)
    hits = await hybrid_search(
        db=db,
        library_id=library.id,
        query=q,
        provider=provider,
        limit=limit,
        exclude_private_books=True,
    )
    return build_search_response(q, hits)
