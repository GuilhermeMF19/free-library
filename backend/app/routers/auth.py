from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import get_current_user
from app.config import Settings, get_settings
from app.database import get_db
from app.models import User, UserStats
from app.modules.auth.schemas import (
    DemoPlanSwitchRequest,
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
    TokenResponse,
    UserResponse,
)
from app.modules.auth.usecases import (
    login_user,
    refresh_user_tokens,
    register_user,
    switch_demo_plan as switch_demo_plan_uc,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
async def register(
    payload: RegisterRequest,
    db: AsyncSession = Depends(get_db),
) -> TokenResponse:
    """Register a new free-tier user and auto-provision their default library."""
    return await register_user(db, payload)


@router.post("/login", response_model=TokenResponse)
async def login(
    payload: LoginRequest,
    db: AsyncSession = Depends(get_db),
) -> TokenResponse:
    """Authenticate an existing user by email and password."""
    return await login_user(db, payload)


@router.post("/refresh", response_model=TokenResponse)
async def refresh_tokens(
    payload: RefreshRequest,
    db: AsyncSession = Depends(get_db),
) -> TokenResponse:
    """Rotate JWT access and refresh tokens from a valid refresh token."""
    return await refresh_user_tokens(db, payload)


@router.get("/me", response_model=UserResponse)
async def get_me(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserResponse:
    """Return the authenticated user's profile, Elo summary, and active plan limits."""
    stats_res = await db.execute(
        select(UserStats.level).where(UserStats.user_id == current_user.id)
    )
    level = stats_res.scalar_one_or_none() or 1
    return UserResponse.from_user(current_user, level=level)


@router.post("/demo-plan", response_model=UserResponse)
async def switch_demo_plan(
    payload: DemoPlanSwitchRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> UserResponse:
    """Switch the authenticated user's plan tier when demo plan switching is enabled."""
    return await switch_demo_plan_uc(db, current_user, payload, settings)
