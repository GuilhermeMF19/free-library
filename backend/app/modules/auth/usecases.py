import asyncio
import uuid

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)
from app.config import Settings
from app.models import Library, RoomItem, Shelf, User, UserStats
from app.modules.auth.exceptions import (
    DemoPlanSwitchDisabledError,
    EmailAlreadyRegisteredError,
    InvalidCredentialsError,
)
from app.modules.auth.schemas import (
    DemoPlanSwitchRequest,
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
    TokenResponse,
    UserResponse,
)

DEFAULT_SHELF_NAMES = ("Estudos Gerais", "Tecnologia", "Referências", "Anotações")


def build_token_response(user: User, *, level: int = 1) -> TokenResponse:
    """Issue fresh access and refresh tokens for a user."""
    return TokenResponse(
        access_token=create_access_token(user.id),
        refresh_token=create_refresh_token(user.id),
        user=UserResponse.from_user(user, level=level),
    )


async def _get_user_level(db: AsyncSession, user_id: uuid.UUID) -> int:
    res = await db.execute(
        select(UserStats.level).where(UserStats.user_id == user_id)
    )
    return res.scalar_one_or_none() or 1


async def register_user(db: AsyncSession, payload: RegisterRequest) -> TokenResponse:
    """Register a new free-tier user and auto-provision their default library."""
    email = payload.email.strip().lower()
    existing = await db.execute(select(User).where(User.email == email))
    if existing.scalar_one_or_none() is not None:
        raise EmailAlreadyRegisteredError()

    password_hash = await asyncio.to_thread(hash_password, payload.password)
    user = User(
        email=email,
        password_hash=password_hash,
        name=payload.name.strip(),
        plan_tier="free",
    )
    db.add(user)

    try:
        await db.flush()
    except IntegrityError as exc:
        await db.rollback()
        raise EmailAlreadyRegisteredError() from exc

    library_name = (
        payload.library_name.strip()
        if payload.library_name and payload.library_name.strip()
        else "Minha Biblioteca"
    )
    library = Library(
        user_id=user.id,
        name=library_name,
        room_theme="nogueira_classica",
        lighting_preset="warm",
        visibility="private",
    )
    db.add(library)
    await db.flush()

    bookcase = RoomItem(
        library_id=library.id,
        slot_key="wall_left_1",
        item_type="bookcase",
        style_variant="classic_walnut",
        finish_variant="walnut",
    )
    db.add(bookcase)
    await db.flush()

    for idx, shelf_name in enumerate(DEFAULT_SHELF_NAMES):
        db.add(
            Shelf(
                library_id=library.id,
                room_item_id=bookcase.id,
                name=shelf_name,
                position_index=idx,
            )
        )

    await db.commit()
    await db.refresh(user)
    return build_token_response(user)


async def login_user(db: AsyncSession, payload: LoginRequest) -> TokenResponse:
    """Authenticate an existing user by email and password."""
    email = payload.email.strip().lower()
    result = await db.execute(select(User).where(User.email == email))
    user = result.scalar_one_or_none()

    is_valid = user is not None and await asyncio.to_thread(
        verify_password, payload.password, user.password_hash
    )
    if not is_valid:
        raise InvalidCredentialsError()

    return build_token_response(user, level=await _get_user_level(db, user.id))


async def refresh_user_tokens(
    db: AsyncSession,
    payload: RefreshRequest,
) -> TokenResponse:
    """Rotate JWT access and refresh tokens from a valid refresh token."""
    user_id = decode_token(payload.refresh_token, expected_type="refresh")
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found",
        )

    return build_token_response(user, level=await _get_user_level(db, user.id))


async def switch_demo_plan(
    db: AsyncSession,
    current_user: User,
    payload: DemoPlanSwitchRequest,
    settings: Settings,
) -> UserResponse:
    """Switch the authenticated user's plan tier when demo plan switching is enabled."""
    if not settings.allow_demo_plan_switch:
        raise DemoPlanSwitchDisabledError()

    current_user.plan_tier = payload.plan_tier
    await db.commit()
    await db.refresh(current_user)
    return UserResponse.from_user(
        current_user, level=await _get_user_level(db, current_user.id)
    )
