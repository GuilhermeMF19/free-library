from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Book, Library
from app.modules.books.schemas import BookDetailOut
from app.modules.library.schemas import LibraryResponse
from app.modules.library.usecases import build_library_response
from app.modules.search.schemas import SearchResponse
from app.modules.search.usecases import build_search_response
from app.services.embeddings import EmbeddingProvider
from app.services.search import hybrid_search


async def get_shared_library_by_slug_row(db: AsyncSession, slug: str) -> Library:
    """Resolve a public library by public_slug or raise HTTP 404."""
    result = await db.execute(
        select(Library).where(
            Library.public_slug == slug,
            Library.visibility == "public",
        )
    )
    library = result.scalar_one_or_none()
    if library is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Shared library not found",
        )
    return library


async def get_shared_library_by_token_row(db: AsyncSession, token: str) -> Library:
    """Resolve an unlisted or public library by share_token or raise HTTP 404."""
    result = await db.execute(
        select(Library).where(
            Library.share_token == token,
            Library.visibility.in_(("unlisted", "public")),
        )
    )
    library = result.scalar_one_or_none()
    if library is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Shared library not found",
        )
    return library


async def get_shared_library_response(
    db: AsyncSession, library: Library
) -> LibraryResponse:
    """Build read-only LibraryResponse excluding private books and share_token."""
    return await build_library_response(db, library, exclude_private_books=True)


async def get_shared_book_detail(
    db: AsyncSession, library: Library, book_id: UUID
) -> BookDetailOut:
    """Return full Markdown detail for a non-private book in a shared library."""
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


async def search_shared_library(
    db: AsyncSession,
    library: Library,
    *,
    query: str,
    limit: int,
    provider: EmbeddingProvider | None,
) -> SearchResponse:
    """Run read-only hybrid search scoped to non-private books in a shared library."""
    hits = await hybrid_search(
        db=db,
        library_id=library.id,
        query=query,
        provider=provider,
        limit=limit,
        exclude_private_books=True,
    )
    return build_search_response(query, hits)
