from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Book, Library, User
from app.modules.books.exceptions import BookNotFoundError
from app.modules.books.schemas import BookDetailOut
from app.modules.library.exceptions import LibraryNotFoundError
from app.modules.library.schemas import LibraryResponse
from app.modules.search.schemas import SearchResponse
from app.seed import DEMO_SANDBOX_EMAIL
from app.services.embeddings import EmbeddingProvider
from app.services.search import hybrid_search
from app.modules.library.usecases import build_library_response
from app.modules.search.usecases import build_search_response


async def get_demo_library_row(db: AsyncSession) -> Library:
    """Resolve the public demo library or raise HTTP 404 if not yet seeded."""
    primary_res = await db.execute(
        select(Library)
        .join(User, Library.user_id == User.id)
        .where(User.email == DEMO_SANDBOX_EMAIL, Library.visibility == "public")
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


async def get_demo_library(db: AsyncSession) -> LibraryResponse:
    """Return the read-only public demo library with room items, shelves, and book summaries."""
    library = await get_demo_library_row(db)
    return await build_library_response(db, library, exclude_private_books=True)


async def get_demo_book(db: AsyncSession, book_id: UUID) -> BookDetailOut:
    """Return full Markdown details for a non-private book in the public demo library."""
    library = await get_demo_library_row(db)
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


async def search_demo_library(
    db: AsyncSession,
    *,
    query: str,
    limit: int,
    provider: EmbeddingProvider | None,
) -> SearchResponse:
    """Run read-only hybrid search scoped strictly to the public demo library."""
    library = await get_demo_library_row(db)
    hits = await hybrid_search(
        db=db,
        library_id=library.id,
        query=query,
        provider=provider,
        limit=limit,
        exclude_private_books=True,
    )
    return build_search_response(query, hits)
