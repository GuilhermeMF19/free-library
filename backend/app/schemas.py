from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models import User
from app.plans import get_plan_limits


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
    email: EmailStr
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

    email: EmailStr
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
