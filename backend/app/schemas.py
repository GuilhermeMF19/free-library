"""Backward-compatible re-export of domain DTOs."""

from app.modules.auth.schemas import (
    AccountEmail,
    DemoPlanSwitchRequest,
    LoginRequest,
    PlanLimitsOut,
    RefreshRequest,
    RegisterRequest,
    TokenResponse,
    UserResponse,
)
from app.modules.books.schemas import (
    BookCreateRequest,
    BookDetailOut,
    BookUpdateRequest,
)
from app.modules.library.schemas import (
    BookSummaryOut,
    LibraryResponse,
    LibraryThemeUpdateRequest,
    RoomItemOut,
    RoomSlotUpsertRequest,
    ShelfOut,
    ShelfRenameRequest,
)
from app.modules.search.schemas import SearchHitOut, SearchResponse

__all__ = [
    "AccountEmail",
    "BookCreateRequest",
    "BookDetailOut",
    "BookSummaryOut",
    "BookUpdateRequest",
    "DemoPlanSwitchRequest",
    "LibraryResponse",
    "LibraryThemeUpdateRequest",
    "LoginRequest",
    "PlanLimitsOut",
    "RefreshRequest",
    "RegisterRequest",
    "RoomItemOut",
    "RoomSlotUpsertRequest",
    "SearchHitOut",
    "SearchResponse",
    "ShelfOut",
    "ShelfRenameRequest",
    "TokenResponse",
    "UserResponse",
]
