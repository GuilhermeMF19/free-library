from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class RoomItemOut(BaseModel):
    """Serialized furniture or bookcase item placed in a room slot."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    slot_key: str
    item_type: str
    style_variant: str
    finish_variant: str


class ShelfOut(BaseModel):
    """Serialized shelf attached to a bookcase with book count."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    room_item_id: UUID
    name: str
    position_index: int
    capacity: int
    book_count: int = 0


class BookSummaryOut(BaseModel):
    """Lightweight book representation for 3D shelf rendering without full Markdown body."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    shelf_id: UUID
    position_on_shelf: int
    title: str
    spine_color: str
    spine_style: str
    source_type: str
    visibility: str
    embedding_status: str
    created_at: datetime
    updated_at: datetime


class LibraryResponse(BaseModel):
    """Complete 3D library state including theme, room items, shelves, and book summaries."""

    id: UUID
    user_id: UUID
    name: str
    room_theme: str
    lighting_preset: str
    visibility: Literal["private", "unlisted", "public"]
    public_slug: str | None = None
    share_token: str | None = None
    room_items: list[RoomItemOut]
    shelves: list[ShelfOut]
    books: list[BookSummaryOut]


class LibraryThemeUpdateRequest(BaseModel):
    """Payload for switching room theme and/or lighting preset."""

    room_theme: str | None = Field(default=None, min_length=1, max_length=64)
    lighting_preset: str | None = Field(default=None, min_length=1, max_length=64)


class RoomSlotUpsertRequest(BaseModel):
    """Payload for placing or updating an item in a curated room slot."""

    item_type: str = Field(min_length=1, max_length=64)
    style_variant: str = Field(min_length=1, max_length=64)
    finish_variant: str = Field(min_length=1, max_length=64)


class ShelfRenameRequest(BaseModel):
    """Payload for renaming, reordering, or moving an existing shelf."""

    name: str | None = Field(default=None, min_length=1, max_length=255)
    room_item_id: UUID | None = None
    position_index: int | None = Field(default=None, ge=0, le=15)


class LibraryVisibilityUpdateRequest(BaseModel):
    """Payload for updating library visibility, public slug, and share token."""

    visibility: Literal["private", "unlisted", "public"]
    public_slug: str | None = Field(default=None, max_length=80)
    regenerate_share_token: bool = False
