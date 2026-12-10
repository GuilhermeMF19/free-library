import re
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from email_validator import EmailNotValidError, validate_email
from pydantic import AfterValidator, BaseModel, ConfigDict, EmailStr, Field, model_validator

from app.models import User
from app.modules.gamification.schemas import EloOut
from app.modules.gamification.service import get_elo_for_level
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
    avatar_url: str | None = None
    level: int = 1
    elo: EloOut | None = None
    plan_tier: Literal["free", "premium"]
    created_at: datetime
    limits: PlanLimitsOut

    @classmethod
    def from_user(cls, user: User, *, level: int = 1) -> "UserResponse":
        """Build a UserResponse including derived Freemium plan limits and Elo summary."""
        limits = get_plan_limits(user.plan_tier)
        tier = get_elo_for_level(level)
        return cls(
            id=user.id,
            email=user.email,
            name=user.name,
            avatar_url=user.avatar_url,
            level=level,
            elo=EloOut(
                key=tier.key,
                label=tier.label,
                min_level=tier.min_level,
                max_level=tier.max_level,
                color=tier.color,
            ),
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
    password_confirm: str | None = Field(default=None, max_length=128)
    name: str = Field(min_length=1, max_length=255)
    library_name: str | None = Field(default=None, max_length=255)

    @model_validator(mode="after")
    def validate_password_confirm(self) -> "RegisterRequest":
        """Ensure password_confirm matches password when provided."""
        if (
            self.password_confirm is not None
            and self.password_confirm != self.password
        ):
            raise ValueError("As senhas não coincidem")
        return self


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
