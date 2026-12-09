from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import get_current_user
from app.modules.library.catalog import get_catalog_payload
from app.database import get_db
from app.models import User
from app.modules.library.schemas import (
    LibraryResponse,
    LibraryThemeUpdateRequest,
    LibraryVisibilityUpdateRequest,
    RoomSlotUpsertRequest,
    ShelfOut,
    ShelfRenameRequest,
)
from app.modules.library.usecases import (
    ShelfNotEmptyError,
    delete_room_slot as delete_room_slot_uc,
    get_user_library,
    update_library_theme as update_library_theme_uc,
    update_library_visibility as update_library_visibility_uc,
    update_shelf as update_shelf_uc,
    upsert_room_slot as upsert_room_slot_uc,
)

__all__ = ["ShelfNotEmptyError", "router"]

router = APIRouter(tags=["library"])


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
    return await get_user_library(db, current_user.id)


@router.patch("/api/library/theme", response_model=LibraryResponse)
async def update_library_theme(
    payload: LibraryThemeUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> LibraryResponse:
    """Switch the library room theme and/or lighting preset respecting Freemium limits."""
    return await update_library_theme_uc(db, user=current_user, payload=payload)


@router.patch("/api/library/visibility", response_model=LibraryResponse)
async def update_library_visibility(
    payload: LibraryVisibilityUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> LibraryResponse:
    """Update library visibility (private/unlisted/public), slug, and share token."""
    return await update_library_visibility_uc(db, user=current_user, payload=payload)


@router.put("/api/library/slots/{slot_key}", response_model=LibraryResponse)
async def upsert_room_slot(
    slot_key: str,
    payload: RoomSlotUpsertRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> LibraryResponse:
    """Place or update a furniture or bookcase item in a curated room slot."""
    return await upsert_room_slot_uc(
        db,
        user=current_user,
        slot_key=slot_key,
        payload=payload,
    )


@router.delete("/api/library/slots/{slot_key}", response_model=LibraryResponse)
async def delete_room_slot(
    slot_key: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> LibraryResponse:
    """Remove a furniture or empty bookcase item from a curated room slot."""
    return await delete_room_slot_uc(
        db,
        user_id=current_user.id,
        slot_key=slot_key,
    )


@router.patch("/api/shelves/{shelf_id}", response_model=ShelfOut)
async def rename_shelf(
    shelf_id: UUID,
    payload: ShelfRenameRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ShelfOut:
    """Rename, reorder, or move a shelf between bookcases for the authenticated user."""
    return await update_shelf_uc(
        db,
        user_id=current_user.id,
        shelf_id=shelf_id,
        payload=payload,
    )
