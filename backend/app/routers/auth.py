import asyncio

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import (
    create_access_token,
    create_refresh_token,
    decode_token,
    get_current_user,
    hash_password,
    verify_password,
)
from app.config import Settings, get_settings
from app.database import get_db
from app.models import Library, RoomItem, Shelf, User
from app.schemas import (
    DemoPlanSwitchRequest,
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
    TokenResponse,
    UserResponse,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])

DEFAULT_SHELF_NAMES = ("Estudos Gerais", "Tecnologia", "Referências", "Anotações")


def _build_token_response(user: User) -> TokenResponse:
    """Issue fresh access and refresh tokens for a user."""
    return TokenResponse(
        access_token=create_access_token(user.id),
        refresh_token=create_refresh_token(user.id),
        user=UserResponse.from_user(user),
    )


@router.post(
    "/register",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
)
async def register(
    payload: RegisterRequest,
    db: AsyncSession = Depends(get_db),
) -> TokenResponse:
    """Register a free user and auto-provision their initial 3D library."""
    email = payload.email.strip().lower()
    existing = await db.execute(select(User).where(User.email == email))
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email already registered",
        )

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
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email already registered",
        ) from exc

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
    return _build_token_response(user)


@router.post("/login", response_model=TokenResponse)
async def login(
    payload: LoginRequest,
    db: AsyncSession = Depends(get_db),
) -> TokenResponse:
    """Authenticate an existing user by email and password."""
    email = payload.email.strip().lower()
    result = await db.execute(select(User).where(User.email == email))
    user = result.scalar_one_or_none()

    is_valid = user is not None and await asyncio.to_thread(
        verify_password, payload.password, user.password_hash
    )
    if not is_valid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    return _build_token_response(user)


@router.post("/refresh", response_model=TokenResponse)
async def refresh_tokens(
    payload: RefreshRequest,
    db: AsyncSession = Depends(get_db),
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

    return _build_token_response(user)


@router.get("/me", response_model=UserResponse)
async def get_me(current_user: User = Depends(get_current_user)) -> UserResponse:
    """Return the authenticated user's profile and active plan limits."""
    return UserResponse.from_user(current_user)


@router.post("/demo-plan", response_model=UserResponse)
async def switch_demo_plan(
    payload: DemoPlanSwitchRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> UserResponse:
    """Switch the authenticated user's plan tier when demo plan switching is enabled."""
    if not settings.allow_demo_plan_switch:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Demo plan switching is disabled",
        )

    current_user.plan_tier = payload.plan_tier
    await db.commit()
    await db.refresh(current_user)
    return UserResponse.from_user(current_user)
