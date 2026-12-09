from uuid import UUID

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    Query,
    Request,
    Response,
    UploadFile,
    status,
)
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import get_current_user
from app.config import Settings, get_settings
from app.database import get_db
from app.models import User
from app.modules.books.schemas import (
    BookCreateRequest,
    BookDetailOut,
    BookSummaryOut,
    BookUpdateRequest,
)
from app.modules.books.usecases import (
    BookIndexingHook,
    create_book as create_book_uc,
    delete_book as delete_book_uc,
    get_book as get_book_uc,
    import_book_document,
    list_books as list_books_uc,
    update_book as update_book_uc,
)

router = APIRouter(prefix="/api/books", tags=["books"])


def get_book_indexing_hook(request: Request) -> BookIndexingHook | None:
    """Return the optional background book indexing hook registered on app.state."""
    return getattr(request.app.state, "enqueue_book_indexing", None)


@router.get("", response_model=list[BookSummaryOut])
async def list_books(
    shelf_id: UUID | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[BookSummaryOut]:
    """List books in the authenticated user's library, optionally filtered by shelf."""
    return await list_books_uc(db, user_id=current_user.id, shelf_id=shelf_id)


@router.post("", response_model=BookDetailOut, status_code=status.HTTP_201_CREATED)
async def create_book(
    payload: BookCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    indexing_hook: BookIndexingHook | None = Depends(get_book_indexing_hook),
) -> BookDetailOut:
    """Create a manual Markdown book on a shelf within the user's plan quota."""
    return await create_book_uc(
        db,
        user=current_user,
        payload=payload,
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
    data = await file.read(settings.max_upload_bytes + 1)
    return await import_book_document(
        db,
        user=current_user,
        filename=file.filename or "",
        data=data,
        shelf_id=shelf_id,
        title=title,
        spine_color=spine_color,
        spine_style=spine_style,
        settings=settings,
        indexing_hook=indexing_hook,
    )


@router.get("/{book_id}", response_model=BookDetailOut)
async def get_book(
    book_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> BookDetailOut:
    """Return full details and Markdown content for a book owned by the current user."""
    return await get_book_uc(db, user_id=current_user.id, book_id=book_id)


@router.patch("/{book_id}", response_model=BookDetailOut)
async def update_book(
    book_id: UUID,
    payload: BookUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    indexing_hook: BookIndexingHook | None = Depends(get_book_indexing_hook),
) -> BookDetailOut:
    """Update a book's metadata, content, or shelf placement and refresh its FTS vector."""
    return await update_book_uc(
        db,
        user_id=current_user.id,
        book_id=book_id,
        payload=payload,
        indexing_hook=indexing_hook,
    )


@router.delete("/{book_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_book(
    book_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """Delete a book owned by the authenticated user."""
    await delete_book_uc(db, user_id=current_user.id, book_id=book_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
