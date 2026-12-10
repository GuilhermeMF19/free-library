import io
import uuid
from collections.abc import AsyncGenerator
from pathlib import Path

import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from PIL import Image
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.database import engine, get_db
from app.main import app


@pytest_asyncio.fixture
async def db_session_isolated() -> AsyncGenerator[AsyncSession, None]:
    """Provide an async session wrapped in a rolled-back outer transaction."""
    async with engine.connect() as conn:
        trans = await conn.begin()
        session = AsyncSession(
            bind=conn,
            join_transaction_mode="create_savepoint",
            expire_on_commit=False,
        )
        try:
            yield session
        finally:
            await session.close()
            await trans.rollback()
    await engine.dispose()


@pytest_asyncio.fixture
async def client(
    db_session_isolated: AsyncSession, tmp_path: Path
) -> AsyncGenerator[AsyncClient, None]:
    """Provide an AsyncClient wired to the isolated test DB session and temp uploads dir."""

    async def override_get_db() -> AsyncGenerator[AsyncSession, None]:
        yield db_session_isolated

    def override_get_settings() -> Settings:
        base = get_settings()
        return base.model_copy(update={"uploads_dir": str(tmp_path)})

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_settings] = override_get_settings
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as async_client:
        yield async_client
    app.dependency_overrides.clear()
    get_settings.cache_clear()


async def _register_user(client: AsyncClient, name: str = "Leitor Perfil") -> str:
    email = f"profile-{uuid.uuid4().hex[:8]}@example.com"
    resp = await client.post(
        "/api/auth/register",
        json={
            "email": email,
            "password": "strong-password-123",
            "name": name,
        },
    )
    assert resp.status_code == 201
    return resp.json()["access_token"]


def _make_png_bytes(width: int = 320, height: int = 240) -> bytes:
    img = Image.new("RGB", (width, height), color=(212, 160, 50))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


async def test_get_and_update_profile_name_and_bio(client: AsyncClient) -> None:
    """GET /api/profile and PATCH /api/profile read and update name and bio."""
    token = await _register_user(client)
    headers = {"Authorization": f"Bearer {token}"}

    get_resp = await client.get("/api/profile", headers=headers)
    assert get_resp.status_code == 200
    data = get_resp.json()
    assert data["name"] == "Leitor Perfil"
    assert data["bio"] is None
    assert data["stats"]["level"] == 1
    assert data["stats"]["elo"]["key"] == "iron"
    assert len(data["achievements"]) == 12

    patch_resp = await client.patch(
        "/api/profile",
        headers=headers,
        json={"name": "Leitor Atualizado", "bio": "Estudando arquitetura e livros."},
    )
    assert patch_resp.status_code == 200
    updated = patch_resp.json()
    assert updated["name"] == "Leitor Atualizado"
    assert updated["bio"] == "Estudando arquitetura e livros."


async def test_upload_valid_png_converts_to_webp_and_serves_file(
    client: AsyncClient, tmp_path: Path
) -> None:
    """POST /api/profile/avatar converts PNG to 256x256 WebP, serves it, and DELETE removes it."""
    token = await _register_user(client)
    headers = {"Authorization": f"Bearer {token}"}

    png_bytes = _make_png_bytes()
    upload_resp = await client.post(
        "/api/profile/avatar",
        headers=headers,
        files={"file": ("avatar.png", png_bytes, "image/png")},
    )
    assert upload_resp.status_code == 200
    avatar_url = upload_resp.json()["avatar_url"]
    assert avatar_url.startswith("/api/uploads/avatars/")
    assert avatar_url.endswith(".webp")

    filename = avatar_url.rsplit("/", 1)[-1]
    saved_file = tmp_path / "avatars" / filename
    assert saved_file.exists()

    with Image.open(saved_file) as img:
        assert img.format == "WEBP"
        assert img.size == (256, 256)

    serve_resp = await client.get(avatar_url)
    assert serve_resp.status_code == 200
    assert serve_resp.headers["content-type"] == "image/webp"

    me_resp = await client.get("/api/auth/me", headers=headers)
    assert me_resp.status_code == 200
    assert me_resp.json()["avatar_url"] == avatar_url

    del_resp = await client.delete("/api/profile/avatar", headers=headers)
    assert del_resp.status_code == 200
    assert del_resp.json()["avatar_url"] is None
    assert not saved_file.exists()


async def test_upload_rejects_svg_or_corrupt_bytes_with_400(
    client: AsyncClient,
) -> None:
    """SVG or invalid binary masquerading as PNG must be rejected with HTTP 400."""
    token = await _register_user(client)
    headers = {"Authorization": f"Bearer {token}"}

    svg_resp = await client.post(
        "/api/profile/avatar",
        headers=headers,
        files={
            "file": (
                "evil.svg",
                b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
                "image/svg+xml",
            )
        },
    )
    assert svg_resp.status_code == 400
    assert svg_resp.json()["code"] == "INVALID_IMAGE"

    fake_png_resp = await client.post(
        "/api/profile/avatar",
        headers=headers,
        files={"file": ("fake.png", b"not-a-real-png-binary", "image/png")},
    )
    assert fake_png_resp.status_code == 400
    assert fake_png_resp.json()["code"] == "INVALID_IMAGE"


async def test_upload_rejects_file_over_2mb_with_413(client: AsyncClient) -> None:
    """Avatar uploads larger than 2_097_152 bytes must return HTTP 413."""
    token = await _register_user(client)
    headers = {"Authorization": f"Bearer {token}"}

    oversized = b"x" * (2_097_152 + 1)
    resp = await client.post(
        "/api/profile/avatar",
        headers=headers,
        files={"file": ("big.png", oversized, "image/png")},
    )
    assert resp.status_code == 413
    assert resp.json()["code"] == "AVATAR_TOO_LARGE"


async def test_avatar_endpoint_blocks_path_traversal(client: AsyncClient) -> None:
    """Path traversal attempts on /api/uploads/avatars/ must return 400 or 404."""
    resp1 = await client.get("/api/uploads/avatars/../../.env")
    assert resp1.status_code in (400, 404)

    resp2 = await client.get("/api/uploads/avatars/..%2F..%2F.env")
    assert resp2.status_code in (400, 404)


async def test_creating_book_increments_xp_and_unlocks_first_book(
    client: AsyncClient,
) -> None:
    """Creating a book triggers gamification hook, granting XP and first_book achievement."""
    token = await _register_user(client)
    headers = {"Authorization": f"Bearer {token}"}

    lib_resp = await client.get("/api/library", headers=headers)
    assert lib_resp.status_code == 200
    shelf_id = lib_resp.json()["shelves"][0]["id"]

    book_resp = await client.post(
        "/api/books",
        headers=headers,
        json={
            "shelf_id": shelf_id,
            "title": "Primeiro Livro",
            "content_md": "# Cap 1\nConteudo",
        },
    )
    assert book_resp.status_code == 201

    prof_resp = await client.get("/api/profile", headers=headers)
    assert prof_resp.status_code == 200
    stats = prof_resp.json()["stats"]
    assert stats["xp"] >= 125
    assert stats["total_books_created"] == 1
    assert any(
        a["key"] == "first_book" and a["unlocked"]
        for a in prof_resp.json()["achievements"]
    )
