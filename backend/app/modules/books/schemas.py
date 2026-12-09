from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.modules.library.schemas import BookSummaryOut


class BookCreateRequest(BaseModel):
    """Payload for creating a new book manually in the user's library."""

    title: str = Field(min_length=1, max_length=500)
    content_md: str = Field(default="")
    shelf_id: UUID | None = None
    position_on_shelf: int | None = Field(default=None, ge=0)
    spine_color: str = Field(default="#6b2d26", min_length=1, max_length=32)
    spine_style: str = Field(default="classic", min_length=1, max_length=64)
    visibility: Literal["inherit", "private", "public"] = "inherit"


class BookUpdateRequest(BaseModel):
    """Payload for updating book content, metadata, or shelf placement."""

    title: str | None = Field(default=None, min_length=1, max_length=500)
    content_md: str | None = None
    shelf_id: UUID | None = None
    position_on_shelf: int | None = Field(default=None, ge=0)
    spine_color: str | None = Field(default=None, min_length=1, max_length=32)
    spine_style: str | None = Field(default=None, min_length=1, max_length=64)
    visibility: Literal["inherit", "private", "public"] | None = None


class BookDetailOut(BookSummaryOut):
    """Full book representation including Markdown body and library ID."""

    library_id: UUID
    content_md: str
