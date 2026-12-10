import asyncio
import io
import logging
import re
import uuid
from pathlib import Path

from fastapi import HTTPException, status
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from app.models import User
from app.modules.gamification.service import (
    get_user_gamification_summary,
    safe_record_gamification_event,
)
from app.modules.profile.schemas import (
    ProfileResponse,
    ProfileStatsOut,
    ProfileUpdateRequest,
)

logger = logging.getLogger(__name__)

MAX_AVATAR_BYTES = 2_097_152  # 2 MB
MAX_AVATAR_DIMENSION = 10_000
MAX_AVATAR_PIXELS = 25_000_000
AVATAR_SIZE = (256, 256)
ALLOWED_IMAGE_FORMATS = {"JPEG", "PNG", "WEBP"}
_AVATAR_FILENAME_RE = re.compile(r"^[a-f0-9-]+\.webp$")


class ProfileMediaError(Exception):
    """Structured error for avatar upload validation failures."""

    def __init__(self, status_code: int, code: str, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.code = code
        self.detail = detail


def _avatars_dir(settings: Settings) -> Path:
    return Path(settings.uploads_dir) / "avatars"


def _remove_avatar_file(avatar_url: str | None, settings: Settings) -> None:
    if not avatar_url:
        return
    filename = avatar_url.rsplit("/", 1)[-1]
    if not _AVATAR_FILENAME_RE.match(filename):
        return
    avatars_root = _avatars_dir(settings).resolve()
    candidate = (avatars_root / filename).resolve()
    if candidate.parent == avatars_root:
        candidate.unlink(missing_ok=True)


def _process_and_save_avatar(data: bytes, avatars_root: Path) -> str:
    if len(data) > MAX_AVATAR_BYTES:
        raise ProfileMediaError(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            code="AVATAR_TOO_LARGE",
            detail="A imagem deve ter no máximo 2 MB.",
        )

    try:
        with Image.open(io.BytesIO(data)) as img:
            if img.format not in ALLOWED_IMAGE_FORMATS:
                raise ProfileMediaError(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    code="INVALID_IMAGE",
                    detail="Formato inválido. Envie JPEG, PNG ou WebP.",
                )
            width, height = img.size
            if (
                width <= 0
                or height <= 0
                or width > MAX_AVATAR_DIMENSION
                or height > MAX_AVATAR_DIMENSION
                or width * height > MAX_AVATAR_PIXELS
            ):
                raise ProfileMediaError(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    code="INVALID_IMAGE",
                    detail="Dimensões de imagem inválidas ou excessivas.",
                )
            img.load()
            normalized = ImageOps.exif_transpose(img)
            mode = "RGBA" if normalized.mode in ("RGBA", "LA", "P") else "RGB"
            converted = normalized.convert(mode)
            resized = ImageOps.fit(converted, AVATAR_SIZE, method=Image.Resampling.LANCZOS)

            avatars_root.mkdir(parents=True, exist_ok=True)
            filename = f"{uuid.uuid4().hex}.webp"
            target_path = avatars_root / filename
            resized.save(target_path, format="WEBP", quality=85)
            return filename
    except ProfileMediaError:
        raise
    except (
        UnidentifiedImageError,
        Image.DecompressionBombError,
        Image.DecompressionBombWarning,
        SyntaxError,
        EOFError,
        OSError,
        ValueError,
    ) as exc:
        raise ProfileMediaError(
            status_code=status.HTTP_400_BAD_REQUEST,
            code="INVALID_IMAGE",
            detail="Arquivo de imagem inválido ou corrompido.",
        ) from exc


async def _post_commit_profile_completed(db: AsyncSession, user: User) -> None:
    if user.bio and user.bio.strip() and user.avatar_url:
        await safe_record_gamification_event(db, user.id, "profile_completed")


async def get_profile(db: AsyncSession, user: User) -> ProfileResponse:
    """Return the authenticated user's profile, stats, and achievements."""
    summary = await get_user_gamification_summary(db, user.id)
    return ProfileResponse(
        id=user.id,
        email=user.email,
        name=user.name,
        bio=user.bio,
        avatar_url=user.avatar_url,
        plan_tier=user.plan_tier,  # type: ignore[arg-type]
        created_at=user.created_at,
        stats=ProfileStatsOut(
            xp=summary.xp,
            level=summary.level,
            current_level_xp=summary.current_level_xp,
            next_level_xp=summary.next_level_xp,
            elo=summary.elo,
            current_streak_days=summary.current_streak_days,
            longest_streak_days=summary.longest_streak_days,
            last_activity_date=summary.last_activity_date,
            total_books_created=summary.total_books_created,
            total_pomodoros_completed=summary.total_pomodoros_completed,
            total_reviews_completed=summary.total_reviews_completed,
        ),
        achievements=summary.achievements,
    )


async def update_profile(
    db: AsyncSession,
    user: User,
    payload: ProfileUpdateRequest,
) -> ProfileResponse:
    """Update user's display name and bio."""
    if payload.name is not None:
        clean_name = payload.name.strip()
        if not clean_name:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Name cannot be empty",
            )
        user.name = clean_name

    if "bio" in payload.model_fields_set:
        clean_bio = payload.bio.strip() if payload.bio is not None else None
        user.bio = clean_bio or None

    await db.commit()
    await db.refresh(user)
    await _post_commit_profile_completed(db, user)
    return await get_profile(db, user)


async def upload_avatar(
    db: AsyncSession,
    user: User,
    data: bytes,
    settings: Settings,
) -> ProfileResponse:
    """Validate, resize to 256x256 WebP, save avatar, and remove previous file."""
    if len(data) > MAX_AVATAR_BYTES:
        raise ProfileMediaError(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            code="AVATAR_TOO_LARGE",
            detail="A imagem deve ter no máximo 2 MB.",
        )

    avatars_root = _avatars_dir(settings)
    filename = await asyncio.to_thread(_process_and_save_avatar, data, avatars_root)

    old_avatar_url = user.avatar_url
    user.avatar_url = f"/api/uploads/avatars/{filename}"
    await db.commit()
    await db.refresh(user)

    _remove_avatar_file(old_avatar_url, settings)
    await _post_commit_profile_completed(db, user)
    return await get_profile(db, user)


async def delete_avatar(
    db: AsyncSession,
    user: User,
    settings: Settings,
) -> ProfileResponse:
    """Remove the user's current avatar from disk and clear avatar_url."""
    old_avatar_url = user.avatar_url
    user.avatar_url = None
    await db.commit()
    await db.refresh(user)

    _remove_avatar_file(old_avatar_url, settings)
    return await get_profile(db, user)


def resolve_avatar_file_path(filename: str, settings: Settings) -> Path:
    """Safely resolve an avatar filename inside the avatars directory."""
    if not _AVATAR_FILENAME_RE.match(filename):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid avatar filename",
        )
    avatars_root = _avatars_dir(settings).resolve()
    target = (avatars_root / filename).resolve()
    if target.parent != avatars_root or not target.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Avatar not found",
        )
    return target
