import re
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from email_validator import EmailNotValidError, validate_email
from pydantic import AfterValidator, BaseModel, ConfigDict, EmailStr, Field

from app.models import User
from app.plans import get_plan_limits

_LOCAL_DOMAIN_EMAIL_RE = re.compile(
    r"^[^@\s]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.local$", re.IGNORECASE
)


def _validate_account_email(value: str) -> str:
    """Validate standard emails and allow the seeded internal .local evaluator account."""
    candidate = value.strip()
    if _LOCAL_DOMAIN_EMAIL_RE.match(candidate):
        return candidate.lower()
    try:
        return validate_email(candidate, check_deliverability=False).normalized
    except EmailNotValidError as exc:
        raise ValueError(str(exc)) from exc


AccountEmail = Annotated[str, AfterValidator(_validate_account_email)]


class PlanLimitsOut(BaseModel):
    """Serialized plan quota limits exposed to clients."""

    max_books: int
    max_bookcases: int
    max_shelves: int
    max_furniture_items: int
    max_themes: int
    allowed_themes: list[str]


class UserResponse(BaseModel):
    """Public representation of an authenticated user."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: AccountEmail
    name: str
    plan_tier: Literal["free", "premium"]
    created_at: datetime
    limits: PlanLimitsOut

    @classmethod
    def from_user(cls, user: User) -> "UserResponse":
        """Build a UserResponse including derived Freemium plan limits."""
        limits = get_plan_limits(user.plan_tier)
        return cls(
            id=user.id,
            email=user.email,
            name=user.name,
            plan_tier=user.plan_tier,  # type: ignore[arg-type]
            created_at=user.created_at,
            limits=PlanLimitsOut(
                max_books=limits.max_books,
                max_bookcases=limits.max_bookcases,
                max_shelves=limits.max_shelves,
                max_furniture_items=limits.max_furniture_items,
                max_themes=limits.max_themes,
                allowed_themes=sorted(limits.allowed_themes),
            ),
        )


class RegisterRequest(BaseModel):
    """Payload for registering a new user account."""

    email: EmailStr
    password: str = Field(min_length=6, max_length=128)
    name: str = Field(min_length=1, max_length=255)
    library_name: str | None = Field(default=None, max_length=255)


class LoginRequest(BaseModel):
    """Payload for authenticating with email and password."""

    email: AccountEmail
    password: str = Field(min_length=1, max_length=128)


class RefreshRequest(BaseModel):
    """Payload for rotating JWT access/refresh tokens."""

    refresh_token: str = Field(min_length=1)


class DemoPlanSwitchRequest(BaseModel):
    """Payload for toggling plan tier in portfolio/demo environments."""

    plan_tier: Literal["free", "premium"]


class TokenResponse(BaseModel):
    """JWT token pair and authenticated user profile."""

    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: UserResponse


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
    visibility: str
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


class SearchHitOut(BaseModel):
    """Serialized hybrid search hit for a book or chunk."""

    book_id: UUID
    title: str
    shelf_id: UUID
    chunk_index: int | None
    heading_context: str | None
    highlight: str
    score: float
    match_type: Literal["hybrid", "fts", "vector"]
    embedding_status: str


class SearchResponse(BaseModel):
    """Hybrid search response payload."""

    query: str
    total: int
    hits: list[SearchHitOut]
