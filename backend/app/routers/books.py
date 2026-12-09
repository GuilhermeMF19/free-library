import asyncio
import inspect
from collections.abc import Awaitable, Callable
from uuid import UUID

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    Response,
    UploadFile,
    status,
)
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import get_current_user
from app.config import Settings, get_settings
from app.database import get_db
from app.models import Book, Library, Shelf, User
from app.plans import PlanLimitExceededError, get_plan_limits
from app.routers.library import _get_user_library
from app.schemas import (
    BookCreateRequest,
    BookDetailOut,
    BookSummaryOut,
    BookUpdateRequest,
)
from app.services.importers import ImportValidationError, extract_document_content
from app.services.text import build_portuguese_tsvector

router = APIRouter(prefix="/api/books", tags=["books"])

BookIndexingHook = Callable[[UUID], Awaitable[None] | None]


def get_book_indexing_hook(request: Request) -> BookIndexingHook | None:
    """Return the optional background book indexing hook registered on app.state."""
    return getattr(request.app.state, "enqueue_book_indexing", None)


async def _invoke_indexing_hook(
    hook: BookIndexingHook | None,
    book_id: UUID,
) -> None:
    """Invoke the optional indexing hook, awaiting it if it returns an awaitable."""
    if hook is None:
        return
    result = hook(book_id)
    if inspect.isawaitable(result):
        await result


def _build_search_tsv(title: str, content_md: str):
    """Build a PostgreSQL Portuguese full-text search vector expression."""
    return build_portuguese_tsvector(f"{title} {content_md}")


async def _resolve_shelf(
    db: AsyncSession,
    library_id: UUID,
    shelf_id: UUID | None,
) -> Shelf:
    """Verify target shelf belongs to the user's library or pick the first available shelf."""
    if shelf_id is not None:
        shelf_res = await db.execute(
            select(Shelf).where(Shelf.id == shelf_id, Shelf.library_id == library_id)
        )
        shelf = shelf_res.scalar_one_or_none()
        if shelf is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Shelf not found",
            )
        return shelf

    first_res = await db.execute(
        select(Shelf)
        .where(Shelf.library_id == library_id)
        .order_by(Shelf.position_index)
    )
    shelf = first_res.scalars().first()
    if shelf is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="No shelf available in library",
        )
    return shelf


async def _next_shelf_position(db: AsyncSession, shelf_id: UUID) -> int:
    """Return the next sequential position index on the given shelf."""
    max_res = await db.execute(
        select(func.coalesce(func.max(Book.position_on_shelf), -1)).where(
            Book.shelf_id == shelf_id
        )
    )
    return int(max_res.scalar_one()) + 1


async def _check_book_quota(
    db: AsyncSession,
    library_id: UUID,
    user: User,
) -> None:
    """Enforce the user's Freemium max_books limit."""
    limits = get_plan_limits(user.plan_tier)
    count_res = await db.execute(
        select(func.count(Book.id)).where(Book.library_id == library_id)
    )
    current_books = int(count_res.scalar_one())
    if current_books >= limits.max_books:
        raise PlanLimitExceededError(
            resource="books",
            limit=limits.max_books,
            current_plan=user.plan_tier,
        )


async def _get_owned_book(
    db: AsyncSession,
    book_id: UUID,
    user_id: UUID,
) -> Book:
    """Fetch a book owned by the authenticated user or raise HTTP 404."""
    result = await db.execute(
        select(Book)
        .join(Library, Book.library_id == Library.id)
        .where(Book.id == book_id, Library.user_id == user_id)
    )
    book = result.scalar_one_or_none()
    if book is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Book not found",
        )
    return book


async def _persist_new_book(
    db: AsyncSession,
    *,
    library_id: UUID,
    shelf_id: UUID,
    position_on_shelf: int | None,
    title: str,
    content_md: str,
    spine_color: str,
    spine_style: str,
    source_type: str,
    visibility: str,
    indexing_hook: BookIndexingHook | None,
) -> BookDetailOut:
    """Insert a new Book with synchronous search_tsv, commit, and trigger indexing hook."""
    position = (
        position_on_shelf
        if position_on_shelf is not None
        else await _next_shelf_position(db, shelf_id)
    )
    book = Book(
        library_id=library_id,
        shelf_id=shelf_id,
        position_on_shelf=position,
        title=title,
        content_md=content_md,
        spine_color=spine_color,
        spine_style=spine_style,
        source_type=source_type,
        visibility=visibility,
        embedding_status="pending",
        search_tsv=_build_search_tsv(title, content_md),
    )
    db.add(book)
    await db.commit()
    await db.refresh(book)
    await _invoke_indexing_hook(indexing_hook, book.id)
    return BookDetailOut.model_validate(book)


@router.get("", response_model=list[BookSummaryOut])
async def list_books(
    shelf_id: UUID | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[BookSummaryOut]:
    """List books in the authenticated user's library, optionally filtered by shelf."""
    library = await _get_user_library(db, current_user.id)
    stmt = select(Book).where(Book.library_id == library.id)
    if shelf_id is not None:
        stmt = stmt.where(Book.shelf_id == shelf_id)
    stmt = stmt.order_by(Book.shelf_id, Book.position_on_shelf, Book.created_at)

    result = await db.execute(stmt)
    return [BookSummaryOut.model_validate(book) for book in result.scalars().all()]


@router.post("", response_model=BookDetailOut, status_code=status.HTTP_201_CREATED)
async def create_book(
    payload: BookCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    indexing_hook: BookIndexingHook | None = Depends(get_book_indexing_hook),
) -> BookDetailOut:
    """Create a manual Markdown book on a shelf within the user's plan quota."""
    clean_title = payload.title.strip()
    if not clean_title:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Book title cannot be empty",
        )

    library = await _get_user_library(db, current_user.id)
    shelf = await _resolve_shelf(db, library.id, payload.shelf_id)
    await _check_book_quota(db, library.id, current_user)

    return await _persist_new_book(
        db,
        library_id=library.id,
        shelf_id=shelf.id,
        position_on_shelf=payload.position_on_shelf,
        title=clean_title,
        content_md=payload.content_md.replace("\x00", ""),
        spine_color=payload.spine_color.strip(),
        spine_style=payload.spine_style.strip(),
        source_type="manual",
        visibility=payload.visibility,
        indexing_hook=indexing_hook,
    )


@router.post("/import", response_model=BookDetailOut, status_code=status.HTTP_201_CREATED)
async def import_book(
    file: UploadFile = File(...),
    shelf_id: UUID | None = Form(default=None),
    title: str | None = Form(default=None),
    spine_color: str = Form(default="#6b2d26"),
    spine_style: str = Form(default="classic"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
    indexing_hook: BookIndexingHook | None = Depends(get_book_indexing_hook),
) -> BookDetailOut:
    """Import a .md, .txt, or .pdf document as a book in the user's library."""
    clean_override_title: str | None = None
    if title is not None:
        clean_override_title = title.strip()
        if not clean_override_title:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Book title cannot be empty",
            )

    clean_color = spine_color.strip()
    clean_style = spine_style.strip()
    if not clean_color or len(clean_color) > 32 or not clean_style or len(clean_style) > 64:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Invalid spine_color or spine_style",
        )

    data = await file.read(settings.max_upload_bytes + 1)
    try:
        extracted_title, content_md, source_type = await asyncio.to_thread(
            extract_document_content,
            file.filename or "",
            data,
            settings.max_upload_bytes,
        )
    except ImportValidationError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail=exc.detail,
        ) from exc

    library = await _get_user_library(db, current_user.id)
    shelf = await _resolve_shelf(db, library.id, shelf_id)
    await _check_book_quota(db, library.id, current_user)

    final_title = (clean_override_title or extracted_title)[:500]
    return await _persist_new_book(
        db,
        library_id=library.id,
        shelf_id=shelf.id,
        position_on_shelf=None,
        title=final_title,
        content_md=content_md,
        spine_color=clean_color,
        spine_style=clean_style,
        source_type=source_type,
        visibility="inherit",
        indexing_hook=indexing_hook,
    )


@router.get("/{book_id}", response_model=BookDetailOut)
async def get_book(
    book_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> BookDetailOut:
    """Return full details and Markdown content for a book owned by the current user."""
    book = await _get_owned_book(db, book_id, current_user.id)
    return BookDetailOut.model_validate(book)


@router.patch("/{book_id}", response_model=BookDetailOut)
async def update_book(
    book_id: UUID,
    payload: BookUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    indexing_hook: BookIndexingHook | None = Depends(get_book_indexing_hook),
) -> BookDetailOut:
    """Update a book's metadata, content, or shelf placement and refresh its FTS vector."""
    book = await _get_owned_book(db, book_id, current_user.id)
    text_changed = False

    if payload.title is not None:
        clean_title = payload.title.strip()
        if not clean_title:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Book title cannot be empty",
            )
        if clean_title != book.title:
            book.title = clean_title
            text_changed = True

    if payload.content_md is not None:
        clean_content = payload.content_md.replace("\x00", "")
        if clean_content != book.content_md:
            book.content_md = clean_content
            text_changed = True

    if payload.shelf_id is not None and payload.shelf_id != book.shelf_id:
        target_shelf = await _resolve_shelf(db, book.library_id, payload.shelf_id)
        book.shelf_id = target_shelf.id
        if payload.position_on_shelf is None:
            book.position_on_shelf = await _next_shelf_position(db, target_shelf.id)

    if payload.position_on_shelf is not None:
        book.position_on_shelf = payload.position_on_shelf

    if payload.spine_color is not None:
        clean_color = payload.spine_color.strip()
        if not clean_color:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="spine_color cannot be empty",
            )
        book.spine_color = clean_color

    if payload.spine_style is not None:
        clean_style = payload.spine_style.strip()
        if not clean_style:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="spine_style cannot be empty",
            )
        book.spine_style = clean_style

    if payload.visibility is not None:
        book.visibility = payload.visibility

    book.search_tsv = _build_search_tsv(book.title, book.content_md)
    if text_changed:
        book.embedding_status = "pending"

    await db.commit()
    await db.refresh(book)
    if text_changed:
        await _invoke_indexing_hook(indexing_hook, book.id)
    return BookDetailOut.model_validate(book)


@router.delete("/{book_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_book(
    book_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """Delete a book owned by the authenticated user."""
    book = await _get_owned_book(db, book_id, current_user.id)
    await db.delete(book)
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
