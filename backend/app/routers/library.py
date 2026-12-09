from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import load_only

from app.auth import get_current_user
from app.catalog import (
    ITEM_CATALOG,
    LIGHTING_PRESETS,
    ROOM_SLOTS,
    ROOM_THEMES,
    get_catalog_payload,
    is_valid_variant,
)
from app.database import get_db
from app.models import Book, Library, RoomItem, Shelf, User
from app.plans import PlanLimitExceededError, get_plan_limits
from app.schemas import (
    BookSummaryOut,
    LibraryResponse,
    LibraryThemeUpdateRequest,
    RoomItemOut,
    RoomSlotUpsertRequest,
    ShelfOut,
    ShelfRenameRequest,
)

router = APIRouter(tags=["library"])


class ShelfNotEmptyError(Exception):
    """Raised when attempting to remove or replace a bookcase slot that contains books."""

    def __init__(self, slot_key: str, book_count: int) -> None:
        self.slot_key = slot_key
        self.book_count = book_count
        super().__init__(
            f"Bookcase slot '{slot_key}' still contains {book_count} book(s)"
        )


async def _get_user_library(db: AsyncSession, user_id: UUID) -> Library:
    """Fetch the authenticated user's primary library or raise 404."""
    result = await db.execute(
        select(Library)
        .where(Library.user_id == user_id)
        .order_by(Library.created_at)
    )
    library = result.scalars().first()
    if library is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Library not found",
        )
    return library


async def _build_library_response(
    db: AsyncSession,
    library: Library,
    exclude_private_books: bool = False,
) -> LibraryResponse:
    """Load room items, shelves, and book summaries for a library."""
    items_res = await db.execute(
        select(RoomItem)
        .where(RoomItem.library_id == library.id)
        .order_by(RoomItem.slot_key)
    )
    room_items = list(items_res.scalars().all())

    shelves_res = await db.execute(
        select(Shelf)
        .where(Shelf.library_id == library.id)
        .order_by(Shelf.room_item_id, Shelf.position_index)
    )
    shelves = list(shelves_res.scalars().all())

    books_stmt = (
        select(Book)
        .options(
            load_only(
                Book.id,
                Book.shelf_id,
                Book.position_on_shelf,
                Book.title,
                Book.spine_color,
                Book.spine_style,
                Book.source_type,
                Book.visibility,
                Book.embedding_status,
                Book.created_at,
                Book.updated_at,
            )
        )
        .where(Book.library_id == library.id)
    )
    if exclude_private_books:
        books_stmt = books_stmt.where(Book.visibility != "private")
    books_res = await db.execute(
        books_stmt.order_by(Book.shelf_id, Book.position_on_shelf)
    )
    books = list(books_res.scalars().all())

    book_counts: dict[UUID, int] = {}
    for book in books:
        book_counts[book.shelf_id] = book_counts.get(book.shelf_id, 0) + 1

    return LibraryResponse(
        id=library.id,
        user_id=library.user_id,
        name=library.name,
        room_theme=library.room_theme,
        lighting_preset=library.lighting_preset,
        visibility=library.visibility,
        room_items=[RoomItemOut.model_validate(item) for item in room_items],
        shelves=[
            ShelfOut(
                id=shelf.id,
                room_item_id=shelf.room_item_id,
                name=shelf.name,
                position_index=shelf.position_index,
                capacity=shelf.capacity,
                book_count=book_counts.get(shelf.id, 0),
            )
            for shelf in shelves
        ],
        books=[BookSummaryOut.model_validate(book) for book in books],
    )


async def _ensure_bookcase_empty(db: AsyncSession, room_item: RoomItem) -> None:
    """Raise ShelfNotEmptyError if the given bookcase room item contains any books."""
    if room_item.item_type != "bookcase":
        return

    count_res = await db.execute(
        select(func.count(Book.id))
        .join(Shelf, Book.shelf_id == Shelf.id)
        .where(Shelf.room_item_id == room_item.id)
    )
    book_count = count_res.scalar_one()
    if book_count > 0:
        raise ShelfNotEmptyError(slot_key=room_item.slot_key, book_count=book_count)


async def _create_bookcase_shelves(
    db: AsyncSession,
    library_id: UUID,
    room_item_id: UUID,
    plan_tier: str,
    max_shelves: int,
) -> None:
    """Validate shelf quota and create fixed shelves for a newly placed bookcase."""
    shelves_to_create = ITEM_CATALOG["bookcase"]["shelves_per_unit"]
    existing_count_res = await db.execute(
        select(func.count(Shelf.id)).where(Shelf.library_id == library_id)
    )
    current_shelves = existing_count_res.scalar_one()
    if current_shelves + shelves_to_create > max_shelves:
        raise PlanLimitExceededError(
            resource="shelves",
            limit=max_shelves,
            current_plan=plan_tier,
        )

    for idx in range(shelves_to_create):
        db.add(
            Shelf(
                library_id=library_id,
                room_item_id=room_item_id,
                name=f"Prateleira {idx + 1}",
                position_index=idx,
            )
        )


@router.get("/api/catalog")
async def get_catalog() -> dict[str, Any]:
    """Return the curated catalog of themes, room slots, furniture items, and lighting."""
    return get_catalog_payload()


@router.get("/api/library", response_model=LibraryResponse)
async def get_my_library(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> LibraryResponse:
    """Return the authenticated user's library theme, room items, shelves, and book summaries."""
    library = await _get_user_library(db, current_user.id)
    return await _build_library_response(db, library)


@router.patch("/api/library/theme", response_model=LibraryResponse)
async def update_library_theme(
    payload: LibraryThemeUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> LibraryResponse:
    """Switch the library room theme and/or lighting preset respecting Freemium limits."""
    if payload.room_theme is None and payload.lighting_preset is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Provide at least one of room_theme or lighting_preset",
        )

    library = await _get_user_library(db, current_user.id)
    limits = get_plan_limits(current_user.plan_tier)

    if payload.room_theme is not None:
        if payload.room_theme not in ROOM_THEMES:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"Unknown room theme: {payload.room_theme}",
            )
        if payload.room_theme not in limits.allowed_themes:
            raise PlanLimitExceededError(
                resource="themes",
                limit=limits.max_themes,
                current_plan=current_user.plan_tier,
            )
        library.room_theme = payload.room_theme

    if payload.lighting_preset is not None:
        if payload.lighting_preset not in LIGHTING_PRESETS:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"Unknown lighting preset: {payload.lighting_preset}",
            )
        library.lighting_preset = payload.lighting_preset

    await db.commit()
    await db.refresh(library)
    return await _build_library_response(db, library)


@router.put("/api/library/slots/{slot_key}", response_model=LibraryResponse)
async def upsert_room_slot(
    slot_key: str,
    payload: RoomSlotUpsertRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> LibraryResponse:
    """Place or update a furniture or bookcase item in a curated room slot."""
    slot_def = ROOM_SLOTS.get(slot_key)
    if slot_def is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Unknown room slot: {slot_key}",
        )

    if payload.item_type not in slot_def["allowed_item_types"]:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Item type '{payload.item_type}' is not allowed in slot '{slot_key}'",
        )

    if not is_valid_variant(
        payload.item_type, payload.style_variant, payload.finish_variant
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Invalid style_variant or finish_variant for item_type",
        )

    library = await _get_user_library(db, current_user.id)
    limits = get_plan_limits(current_user.plan_tier)

    items_res = await db.execute(
        select(RoomItem).where(RoomItem.library_id == library.id)
    )
    all_items = list(items_res.scalars().all())
    existing = next((item for item in all_items if item.slot_key == slot_key), None)

    bookcase_count = sum(1 for item in all_items if item.item_type == "bookcase")
    furniture_count = sum(1 for item in all_items if item.item_type != "bookcase")

    if existing is not None:
        if existing.item_type == payload.item_type:
            existing.style_variant = payload.style_variant
            existing.finish_variant = payload.finish_variant
        else:
            if existing.item_type == "bookcase":
                await _ensure_bookcase_empty(db, existing)
                if furniture_count >= limits.max_furniture_items:
                    raise PlanLimitExceededError(
                        resource="furniture_items",
                        limit=limits.max_furniture_items,
                        current_plan=current_user.plan_tier,
                    )
                await db.execute(
                    delete(Shelf).where(Shelf.room_item_id == existing.id)
                )
            elif payload.item_type == "bookcase":
                if bookcase_count >= limits.max_bookcases:
                    raise PlanLimitExceededError(
                        resource="bookcases",
                        limit=limits.max_bookcases,
                        current_plan=current_user.plan_tier,
                    )
                await _create_bookcase_shelves(
                    db=db,
                    library_id=library.id,
                    room_item_id=existing.id,
                    plan_tier=current_user.plan_tier,
                    max_shelves=limits.max_shelves,
                )

            existing.item_type = payload.item_type
            existing.style_variant = payload.style_variant
            existing.finish_variant = payload.finish_variant
    else:
        if payload.item_type == "bookcase":
            if bookcase_count >= limits.max_bookcases:
                raise PlanLimitExceededError(
                    resource="bookcases",
                    limit=limits.max_bookcases,
                    current_plan=current_user.plan_tier,
                )
            new_item = RoomItem(
                library_id=library.id,
                slot_key=slot_key,
                item_type=payload.item_type,
                style_variant=payload.style_variant,
                finish_variant=payload.finish_variant,
            )
            db.add(new_item)
            await db.flush()
            await _create_bookcase_shelves(
                db=db,
                library_id=library.id,
                room_item_id=new_item.id,
                plan_tier=current_user.plan_tier,
                max_shelves=limits.max_shelves,
            )
        else:
            if furniture_count >= limits.max_furniture_items:
                raise PlanLimitExceededError(
                    resource="furniture_items",
                    limit=limits.max_furniture_items,
                    current_plan=current_user.plan_tier,
                )
            db.add(
                RoomItem(
                    library_id=library.id,
                    slot_key=slot_key,
                    item_type=payload.item_type,
                    style_variant=payload.style_variant,
                    finish_variant=payload.finish_variant,
                )
            )

    await db.commit()
    return await _build_library_response(db, library)


@router.delete("/api/library/slots/{slot_key}", response_model=LibraryResponse)
async def delete_room_slot(
    slot_key: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> LibraryResponse:
    """Remove a furniture or empty bookcase item from a curated room slot."""
    if slot_key not in ROOM_SLOTS:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Unknown room slot: {slot_key}",
        )

    library = await _get_user_library(db, current_user.id)
    item_res = await db.execute(
        select(RoomItem).where(
            RoomItem.library_id == library.id,
            RoomItem.slot_key == slot_key,
        )
    )
    room_item = item_res.scalar_one_or_none()
    if room_item is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Slot '{slot_key}' is already empty",
        )

    await _ensure_bookcase_empty(db, room_item)
    await db.delete(room_item)
    await db.commit()
    return await _build_library_response(db, library)


@router.patch("/api/shelves/{shelf_id}", response_model=ShelfOut)
async def rename_shelf(
    shelf_id: UUID,
    payload: ShelfRenameRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ShelfOut:
    """Rename, reorder, or move a shelf between bookcases for the authenticated user."""
    shelf_res = await db.execute(
        select(Shelf)
        .join(Library, Shelf.library_id == Library.id)
        .where(Shelf.id == shelf_id, Library.user_id == current_user.id)
    )
    shelf = shelf_res.scalar_one_or_none()
    if shelf is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Shelf not found",
        )

    if payload.name is not None:
        clean_name = payload.name.strip()
        if not clean_name:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Shelf name cannot be empty",
            )
        shelf.name = clean_name

    target_room_item_id = payload.room_item_id or shelf.room_item_id
    target_position_index = (
        payload.position_index
        if payload.position_index is not None
        else shelf.position_index
    )

    if (
        target_room_item_id != shelf.room_item_id
        or target_position_index != shelf.position_index
    ):
        target_item_res = await db.execute(
            select(RoomItem).where(
                RoomItem.id == target_room_item_id,
                RoomItem.library_id == shelf.library_id,
                RoomItem.item_type == "bookcase",
            )
        )
        if target_item_res.scalar_one_or_none() is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Target bookcase not found",
            )

        occupant_res = await db.execute(
            select(Shelf).where(
                Shelf.library_id == shelf.library_id,
                Shelf.room_item_id == target_room_item_id,
                Shelf.position_index == target_position_index,
                Shelf.id != shelf.id,
            )
        )
        occupant = occupant_res.scalar_one_or_none()
        if occupant is not None:
            occupant.room_item_id = shelf.room_item_id
            occupant.position_index = shelf.position_index

        shelf.room_item_id = target_room_item_id
        shelf.position_index = target_position_index

    await db.commit()
    await db.refresh(shelf)

    count_res = await db.execute(
        select(func.count(Book.id)).where(Book.shelf_id == shelf.id)
    )
    book_count = count_res.scalar_one()

    return ShelfOut(
        id=shelf.id,
        room_item_id=shelf.room_item_id,
        name=shelf.name,
        position_index=shelf.position_index,
        capacity=shelf.capacity,
        book_count=book_count,
    )
