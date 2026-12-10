from fastapi import APIRouter, Depends, File, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import get_current_user
from app.config import Settings, get_settings
from app.database import get_db
from app.models import User
from app.modules.profile.schemas import ProfileResponse, ProfileUpdateRequest
from app.modules.profile.usecases import (
    MAX_AVATAR_BYTES,
    delete_avatar,
    get_profile,
    resolve_avatar_file_path,
    update_profile,
    upload_avatar,
)

router = APIRouter(tags=["profile"])


@router.get("/api/profile", response_model=ProfileResponse)
async def read_profile(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ProfileResponse:
    """Return the authenticated user's profile, stats, and achievements."""
    return await get_profile(db, current_user)


@router.patch("/api/profile", response_model=ProfileResponse)
async def patch_profile(
    payload: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ProfileResponse:
    """Update the authenticated user's name and bio."""
    return await update_profile(db, current_user, payload)


@router.post("/api/profile/avatar", response_model=ProfileResponse)
async def post_avatar(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ProfileResponse:
    """Upload and convert a profile avatar to 256x256 WebP."""
    data = await file.read(MAX_AVATAR_BYTES + 1)
    return await upload_avatar(db, current_user, data, settings)


@router.delete("/api/profile/avatar", response_model=ProfileResponse)
async def remove_avatar(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ProfileResponse:
    """Delete the authenticated user's avatar."""
    return await delete_avatar(db, current_user, settings)


@router.get("/api/uploads/avatars/{filename}")
async def serve_avatar(
    filename: str,
    settings: Settings = Depends(get_settings),
) -> FileResponse:
    """Serve a stored WebP avatar with strict filename validation and caching."""
    path = resolve_avatar_file_path(filename, settings)
    return FileResponse(
        path,
        media_type="image/webp",
        headers={"Cache-Control": "public, max-age=86400"},
    )
