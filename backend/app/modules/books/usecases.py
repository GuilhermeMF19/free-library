import asyncio
import inspect
import re
from collections.abc import Awaitable, Callable
from io import BytesIO
from pathlib import Path
from uuid import UUID

from fastapi import HTTPException, status
from pypdf import PdfReader
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from app.models import Book, Library, Shelf, User
from app.plans import PlanLimitExceededError, get_plan_limits
from app.modules.books.exceptions import (
    BookNotFoundError,
    BookValidationError,
    ImportValidationError,
)
from app.modules.books.schemas import (
    BookCreateRequest,
    BookDetailOut,
    BookUpdateRequest,
)
from app.modules.library.schemas import BookSummaryOut
from app.services.text import build_portuguese_tsvector
from app.modules.gamification.service import safe_record_gamification_event
from app.modules.library.usecases import get_user_library_row

_SUPPORTED_IMPORT_EXTENSIONS = frozenset({".md", ".txt", ".pdf"})
_MAX_IMPORT_TITLE_LENGTH = 500

def _decode_text_bytes(data: bytes) -> str:
    """Decode text bytes trying UTF-8 (with BOM support) first, then latin-1."""
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = data.decode("latin-1")
    return text.replace("\x00", "").replace("\r\n", "\n").replace("\r", "\n")


def _default_title_from_filename(filename: str) -> str:
    """Derive a non-empty fallback book title from the uploaded filename stem."""
    stem = Path(filename).stem.strip()
    return (stem or "Documento Importado")[:_MAX_IMPORT_TITLE_LENGTH]


def _extract_markdown_title(text: str, fallback: str) -> str:
    """Return the first Markdown H1 heading if present, otherwise the fallback title."""
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped:
            continue
        if stripped.startswith("# "):
            heading = stripped[2:].strip()
            if heading:
                return heading[:_MAX_IMPORT_TITLE_LENGTH]
        break
    return fallback


def _clean_extracted_pdf_page(raw_text: str) -> str:
    """Clean layout whitespace, bullet markers, and excess blank lines from a PDF page."""
    normalized_lines: list[str] = []
    for line in raw_text.replace("\x00", "").splitlines():
        collapsed = re.sub(r"[ \t]{2,}", " ", line).strip()
        if collapsed.startswith(("• ", "◦ ", "▪ ", "– ")):
            normalized_lines.append(f"- {collapsed[2:].strip()}")
        else:
            normalized_lines.append(collapsed)
    return re.sub(r"\n{3,}", "\n\n", "\n".join(normalized_lines)).strip()


def _normalize_txt_content(raw_text: str) -> str:
    """Normalize .txt whitespace and convert form-feed page breaks into Markdown rules."""
    sections: list[str] = []
    for section in raw_text.split("\f"):
        trimmed_lines = "\n".join(line.rstrip() for line in section.splitlines())
        cleaned = re.sub(r"\n{3,}", "\n\n", trimmed_lines).strip()
        if cleaned:
            sections.append(cleaned)
    return "\n\n---\n\n".join(sections)


def _extract_pdf_text(data: bytes) -> str:
    """Extract readable text from an unencrypted PDF payload."""
    try:
        reader = PdfReader(BytesIO(data))
        if reader.is_encrypted:
            raise ImportValidationError(
                status_code=422,
                detail="Encrypted PDFs are not supported",
            )
        pages_text: list[str] = []
        for page in reader.pages:
            raw_text = page.extract_text(extraction_mode="layout") or ""
            if not raw_text.strip():
                raw_text = page.extract_text() or ""
            page_text = _clean_extracted_pdf_page(raw_text)
            if page_text:
                pages_text.append(page_text)
    except ImportValidationError:
        raise
    except Exception as exc:
        raise ImportValidationError(
            status_code=422,
            detail="Invalid or corrupted PDF file",
        ) from exc

    combined = "\n\n---\n\n".join(pages_text).strip()
    if not combined:
        raise ImportValidationError(
            status_code=422,
            detail="PDF contains no extractable text",
        )
    return combined


def _extract_document_content(
    filename: str,
    data: bytes,
    max_bytes: int,
) -> tuple[str, str, str]:
    """Validate and extract (title, content_md, source_type) from .md, .txt, or .pdf bytes."""
    if len(data) > max_bytes:
        raise ImportValidationError(
            status_code=413,
            detail=f"File exceeds maximum allowed size of {max_bytes} bytes",
        )
    if not data:
        raise ImportValidationError(
            status_code=422,
            detail="Uploaded file is empty",
        )

    clean_filename = filename or ""
    suffix = Path(clean_filename).suffix.lower()
    if suffix not in _SUPPORTED_IMPORT_EXTENSIONS:
        raise ImportValidationError(
            status_code=422,
            detail="Unsupported file type. Allowed extensions: .md, .txt, .pdf",
        )

    fallback_title = _default_title_from_filename(clean_filename)
    source_type = suffix.lstrip(".")

    if suffix == ".pdf":
        content_md = _extract_pdf_text(data)
        return fallback_title, content_md, source_type

    decoded = _decode_text_bytes(data)
    text = _normalize_txt_content(decoded) if suffix == ".txt" else decoded.strip()
    if not text:
        raise ImportValidationError(
            status_code=422,
            detail="Document contains no readable text",
        )

    title = (
        _extract_markdown_title(text, fallback_title)
        if suffix == ".md"
        else fallback_title
    )
    return title, text, source_type


BookIndexingHook = Callable[[UUID], Awaitable[None] | None]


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
        raise BookNotFoundError()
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


async def list_books(
    db: AsyncSession,
    *,
    user_id: UUID,
    shelf_id: UUID | None = None,
) -> list[BookSummaryOut]:
    """List books in the authenticated user's library, optionally filtered by shelf."""
    library = await get_user_library_row(db, user_id)
    stmt = select(Book).where(Book.library_id == library.id)
    if shelf_id is not None:
        stmt = stmt.where(Book.shelf_id == shelf_id)
    stmt = stmt.order_by(Book.shelf_id, Book.position_on_shelf, Book.created_at)

    result = await db.execute(stmt)
    return [BookSummaryOut.model_validate(book) for book in result.scalars().all()]


async def create_book(
    db: AsyncSession,
    *,
    user: User,
    payload: BookCreateRequest,
    indexing_hook: BookIndexingHook | None,
) -> BookDetailOut:
    """Create a manual Markdown book on a shelf within the user's plan quota."""
    clean_title = payload.title.strip()
    if not clean_title:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Book title cannot be empty",
        )

    library = await get_user_library_row(db, user.id)
    shelf = await _resolve_shelf(db, library.id, payload.shelf_id)
    await _check_book_quota(db, library.id, user)

    book_out = await _persist_new_book(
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
    await safe_record_gamification_event(db, user.id, "book_created")
    return book_out


async def import_book_document(
    db: AsyncSession,
    *,
    user: User,
    filename: str,
    data: bytes,
    shelf_id: UUID | None,
    title: str | None,
    spine_color: str,
    spine_style: str,
    settings: Settings,
    indexing_hook: BookIndexingHook | None,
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

    try:
        extracted_title, content_md, source_type = await asyncio.to_thread(
            _extract_document_content,
            filename,
            data,
            settings.max_upload_bytes,
        )
    except ImportValidationError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail=exc.detail,
        ) from exc

    library = await get_user_library_row(db, user.id)
    shelf = await _resolve_shelf(db, library.id, shelf_id)
    await _check_book_quota(db, library.id, user)

    final_title = (clean_override_title or extracted_title)[:500]
    book_out = await _persist_new_book(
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
    await safe_record_gamification_event(db, user.id, "book_imported")
    return book_out


async def get_book(
    db: AsyncSession,
    *,
    user_id: UUID,
    book_id: UUID,
) -> BookDetailOut:
    """Return full details and Markdown content for a book owned by the current user."""
    book = await _get_owned_book(db, book_id, user_id)
    return BookDetailOut.model_validate(book)


async def update_book(
    db: AsyncSession,
    *,
    user_id: UUID,
    book_id: UUID,
    payload: BookUpdateRequest,
    indexing_hook: BookIndexingHook | None,
) -> BookDetailOut:
    """Update a book's metadata, content, or shelf placement and refresh its FTS vector."""
    book = await _get_owned_book(db, book_id, user_id)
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


async def delete_book(
    db: AsyncSession,
    *,
    user_id: UUID,
    book_id: UUID,
) -> None:
    """Delete a book owned by the authenticated user."""
    book = await _get_owned_book(db, book_id, user_id)
    await db.delete(book)
    await db.commit()
