import re
import secrets
import unicodedata
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import load_only

from app.modules.library.catalog import (
    ITEM_CATALOG,
    LIGHTING_PRESETS,
    ROOM_SLOTS,
    ROOM_THEMES,
    is_valid_variant,
)
from app.models import Book, Library, RoomItem, Shelf, User
from app.modules.gamification.service import safe_record_gamification_event
from app.plans import PlanLimitExceededError, get_plan_limits
from app.modules.library.exceptions import (
    LibraryNotFoundError,
    ShelfNotEmptyError,
    ShelfNotFoundError,
    SlugAlreadyTakenError,
)
from app.modules.library.schemas import (
    BookSummaryOut,
    LibraryResponse,
    LibraryThemeUpdateRequest,
    LibraryVisibilityUpdateRequest,
    RoomItemOut,
    RoomSlotUpsertRequest,
    ShelfOut,
    ShelfRenameRequest,
)


async def get_user_library_row(db: AsyncSession, user_id: UUID) -> Library:
    """Fetch the authenticated user's primary library or raise HTTP 404."""
    result = await db.execute(
        select(Library)
        .where(Library.user_id == user_id)
        .order_by(Library.created_at)
    )
    library = result.scalars().first()
    if library is None:
        raise LibraryNotFoundError()
    return library


async def build_library_response(
    db: AsyncSession,
    library: Library,
    exclude_private_books: bool = False,
) -> LibraryResponse:
    """Load room items, shelves, and projected book summaries for a library."""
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
        public_slug=library.public_slug,
        share_token=None if exclude_private_books else library.share_token,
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


async def ensure_bookcase_empty(db: AsyncSession, room_item: RoomItem) -> None:
    """Raise ShelfNotEmptyError if any shelf on this bookcase holds books."""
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


async def create_bookcase_shelves(
    db: AsyncSession,
    *,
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


async def get_user_library(db: AsyncSession, user_id: UUID) -> LibraryResponse:
    """Return the authenticated user's full library response."""
    library = await get_user_library_row(db, user_id)
    return await build_library_response(db, library)


async def update_library_theme(
    db: AsyncSession,
    *,
    user: User,
    payload: LibraryThemeUpdateRequest,
) -> LibraryResponse:
    """Switch the library room theme and/or lighting preset respecting Freemium limits."""
    if payload.room_theme is None and payload.lighting_preset is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Provide at least one of room_theme or lighting_preset",
        )

    library = await get_user_library_row(db, user.id)
    limits = get_plan_limits(user.plan_tier)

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
                current_plan=user.plan_tier,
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
    await safe_record_gamification_event(db, user.id, "customizer")
    return await build_library_response(db, library)


async def upsert_room_slot(
    db: AsyncSession,
    *,
    user: User,
    slot_key: str,
    payload: RoomSlotUpsertRequest,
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

    item_spec = ITEM_CATALOG.get(payload.item_type, {})
    if item_spec.get("plan_tier") == "premium" and user.plan_tier != "premium":
        raise PlanLimitExceededError(
            resource="premium_furniture",
            limit=0,
            current_plan=user.plan_tier,
        )

    library = await get_user_library_row(db, user.id)
    limits = get_plan_limits(user.plan_tier)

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
                await ensure_bookcase_empty(db, existing)
                if furniture_count >= limits.max_furniture_items:
                    raise PlanLimitExceededError(
                        resource="furniture_items",
                        limit=limits.max_furniture_items,
                        current_plan=user.plan_tier,
                    )
                await db.execute(
                    delete(Shelf).where(Shelf.room_item_id == existing.id)
                )
            elif payload.item_type == "bookcase":
                if bookcase_count >= limits.max_bookcases:
                    raise PlanLimitExceededError(
                        resource="bookcases",
                        limit=limits.max_bookcases,
                        current_plan=user.plan_tier,
                    )
                await create_bookcase_shelves(
                    db=db,
                    library_id=library.id,
                    room_item_id=existing.id,
                    plan_tier=user.plan_tier,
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
                    current_plan=user.plan_tier,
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
            await create_bookcase_shelves(
                db=db,
                library_id=library.id,
                room_item_id=new_item.id,
                plan_tier=user.plan_tier,
                max_shelves=limits.max_shelves,
            )
        else:
            if furniture_count >= limits.max_furniture_items:
                raise PlanLimitExceededError(
                    resource="furniture_items",
                    limit=limits.max_furniture_items,
                    current_plan=user.plan_tier,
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
    await safe_record_gamification_event(db, user.id, "customizer")
    return await build_library_response(db, library)


async def delete_room_slot(
    db: AsyncSession,
    *,
    user_id: UUID,
    slot_key: str,
) -> LibraryResponse:
    """Remove a furniture or empty bookcase item from a curated room slot."""
    if slot_key not in ROOM_SLOTS:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Unknown room slot: {slot_key}",
        )

    library = await get_user_library_row(db, user_id)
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

    await ensure_bookcase_empty(db, room_item)
    await db.delete(room_item)
    await db.commit()
    return await build_library_response(db, library)


async def update_shelf(
    db: AsyncSession,
    *,
    user_id: UUID,
    shelf_id: UUID,
    payload: ShelfRenameRequest,
) -> ShelfOut:
    """Rename, reorder, or move a shelf between bookcases for the authenticated user."""
    shelf_res = await db.execute(
        select(Shelf)
        .join(Library, Shelf.library_id == Library.id)
        .where(Shelf.id == shelf_id, Library.user_id == user_id)
    )
    shelf = shelf_res.scalar_one_or_none()
    if shelf is None:
        raise ShelfNotFoundError()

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
            raise ShelfNotFoundError("Target bookcase not found")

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


_SLUG_PATTERN = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


def normalize_public_slug(raw: str) -> str:
    """Normalize a user-supplied or library-derived string into a URL-safe slug."""
    ascii_text = (
        unicodedata.normalize("NFKD", raw)
        .encode("ascii", "ignore")
        .decode("ascii")
        .lower()
    )
    collapsed = re.sub(r"[^a-z0-9]+", "-", ascii_text).strip("-")
    return collapsed[:60].rstrip("-")


async def _slug_exists(
    db: AsyncSession, slug: str, exclude_library_id: UUID
) -> bool:
    existing = await db.execute(
        select(Library.id).where(
            Library.public_slug == slug,
            Library.id != exclude_library_id,
        )
    )
    return existing.scalar_one_or_none() is not None


async def _generate_unique_slug(
    db: AsyncSession, base_name: str, library_id: UUID
) -> str:
    base = normalize_public_slug(base_name)
    if len(base) < 3:
        base = "biblioteca"
    candidate = base[:60].rstrip("-")
    if not await _slug_exists(db, candidate, library_id):
        return candidate
    for _ in range(8):
        suffix = secrets.token_hex(3)
        trimmed = base[: 60 - len(suffix) - 1].rstrip("-")
        candidate = f"{trimmed}-{suffix}"
        if not await _slug_exists(db, candidate, library_id):
            return candidate
    return f"biblioteca-{secrets.token_hex(6)}"


async def update_library_visibility(
    db: AsyncSession,
    *,
    user: User,
    payload: LibraryVisibilityUpdateRequest,
) -> LibraryResponse:
    """Update library visibility, normalized public_slug, and share_token."""
    library = await get_user_library_row(db, user.id)
    previous_visibility = library.visibility
    library.visibility = payload.visibility

    if payload.public_slug is not None:
        normalized = normalize_public_slug(payload.public_slug)
        if (
            len(normalized) < 3
            or len(normalized) > 60
            or not _SLUG_PATTERN.match(normalized)
        ):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Slug inválido. Use entre 3 e 60 caracteres alfanuméricos ou hifens.",
            )
        if await _slug_exists(db, normalized, library.id):
            raise SlugAlreadyTakenError(normalized)
        library.public_slug = normalized
    elif payload.visibility == "public" and not library.public_slug:
        library.public_slug = await _generate_unique_slug(
            db, library.name, library.id
        )

    if payload.regenerate_share_token or (
        payload.visibility == "unlisted" and not library.share_token
    ):
        library.share_token = secrets.token_urlsafe(24)

    await db.commit()
    await db.refresh(library)
    if previous_visibility == "private" and payload.visibility in ("public", "unlisted"):
        await safe_record_gamification_event(db, user.id, "library_shared")
    return await build_library_response(db, library)
