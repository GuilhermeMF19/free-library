from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.modules.books.schemas import BookDetailOut
from app.modules.library.schemas import LibraryResponse
from app.modules.search.schemas import SearchResponse
from app.modules.shared.usecases import (
    get_shared_book_detail,
    get_shared_library_by_slug_row,
    get_shared_library_by_token_row,
    get_shared_library_response,
    search_shared_library,
)
from app.routers.search import get_request_embedding_provider

router = APIRouter(prefix="/api/shared", tags=["shared"])


@router.get("/slug/{slug}", response_model=LibraryResponse)
async def get_shared_by_slug(
    slug: str,
    db: AsyncSession = Depends(get_db),
) -> LibraryResponse:
    """Return a public library in read-only mode by its public slug."""
    library = await get_shared_library_by_slug_row(db, slug)
    return await get_shared_library_response(db, library)


@router.get("/slug/{slug}/books/{book_id}", response_model=BookDetailOut)
async def get_shared_book_by_slug(
    slug: str,
    book_id: UUID,
    db: AsyncSession = Depends(get_db),
) -> BookDetailOut:
    """Return full Markdown details for a non-private book in a public library."""
    library = await get_shared_library_by_slug_row(db, slug)
    return await get_shared_book_detail(db, library, book_id)


@router.get("/slug/{slug}/search", response_model=SearchResponse)
async def search_shared_by_slug(
    slug: str,
    request: Request,
    q: str = Query(default="", max_length=500),
    limit: int = Query(default=12, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
) -> SearchResponse:
    """Run read-only hybrid search scoped to a public library."""
    library = await get_shared_library_by_slug_row(db, slug)
    provider = get_request_embedding_provider(request)
    return await search_shared_library(
        db, library, query=q, limit=limit, provider=provider
    )


@router.get("/token/{token}", response_model=LibraryResponse)
async def get_shared_by_token(
    token: str,
    db: AsyncSession = Depends(get_db),
) -> LibraryResponse:
    """Return an unlisted or public library in read-only mode by share token."""
    library = await get_shared_library_by_token_row(db, token)
    return await get_shared_library_response(db, library)


@router.get("/token/{token}/books/{book_id}", response_model=BookDetailOut)
async def get_shared_book_by_token(
    token: str,
    book_id: UUID,
    db: AsyncSession = Depends(get_db),
) -> BookDetailOut:
    """Return full Markdown details for a non-private book in a token-shared library."""
    library = await get_shared_library_by_token_row(db, token)
    return await get_shared_book_detail(db, library, book_id)


@router.get("/token/{token}/search", response_model=SearchResponse)
async def search_shared_by_token(
    token: str,
    request: Request,
    q: str = Query(default="", max_length=500),
    limit: int = Query(default=12, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
) -> SearchResponse:
    """Run read-only hybrid search scoped to a token-shared library."""
    library = await get_shared_library_by_token_row(db, token)
    provider = get_request_embedding_provider(request)
    return await search_shared_library(
        db, library, query=q, limit=limit, provider=provider
    )
